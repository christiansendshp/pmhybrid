import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { describeNotification } from '../../core/notification-format.js';
import { Notification, NotificationsService } from '../../core/notifications.service.js';
import { RealtimeService } from '../../core/realtime.service.js';
import { NotificationPreferences } from './notification-preferences.js';

/** Notifications that say the same thing about the same project, shown once with how many there are (Roadmap UX-01). */
export interface NotificationGroup {
  key: string;
  message: string;
  count: number;
  unreadCount: number;
  latestAt: string;
  ids: string[];
}

/**
 * The header's notifications (brief §29): the button with how many are unread and the panel it opens.
 * Fetched once on load, refreshed each time the panel opens, and pushed live over `RealtimeService`
 * (Roadmap GAP-26) — a push just triggers a refetch, the REST list stays the source of truth for what a
 * notification looks like.
 */
@Component({
  selector: 'app-notifications-menu',
  imports: [MatButtonModule, DatePipe, NotificationPreferences],
  templateUrl: './notifications-menu.html',
  styleUrl: './notifications-menu.scss',
  host: { class: 'notifications' },
})
export class NotificationsMenu implements OnInit {
  private readonly router = inject(Router);
  private readonly notificationsService = inject(NotificationsService);
  private readonly realtimeService = inject(RealtimeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  private readonly pushEffect = effect(() => {
    if (this.realtimeService.notificationsChanged() > 0) {
      void this.reload();
    }
  });

  readonly notifications = signal<Notification[]>([]);
  readonly unreadCount = computed(() => this.notifications().filter((n) => !n.readAt).length);
  /** The failure of loading them, shown in the panel instead of an empty list that looks like "nothing happened". */
  readonly loadError = signal<string | null>(null);
  readonly markingAll = signal(false);
  /** The same message about the same project collapses to one row, newest first. */
  readonly groups = computed<NotificationGroup[]>(() => {
    const groups = new Map<string, NotificationGroup>();
    for (const notification of this.notifications()) {
      const message = describeNotification(notification);
      const key = `${notification.projectId}\u001f${message}`;
      const group = groups.get(key) ?? {
        key,
        message,
        count: 0,
        unreadCount: 0,
        latestAt: notification.createdAt,
        ids: [],
      };
      group.count += 1;
      group.unreadCount += notification.readAt ? 0 : 1;
      group.ids.push(notification.id);
      if (notification.createdAt > group.latestAt) {
        group.latestAt = notification.createdAt;
      }
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => b.latestAt.localeCompare(a.latestAt));
  });
  readonly panelOpen = signal(false);

  async ngOnInit(): Promise<void> {
    // Moving to another page closes the panel: it would otherwise sit over the new one.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.panelOpen.set(false));
    await this.reload();
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.panelOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  closeOnOutsideClick(event: Event): void {
    if (this.panelOpen() && !this.host.nativeElement.contains(event.target as Node)) {
      this.panelOpen.set(false);
    }
  }

  async togglePanel(): Promise<void> {
    const opening = !this.panelOpen();
    this.panelOpen.set(opening);
    if (opening) {
      await this.reload();
    }
  }

  async markRead(notification: Notification): Promise<void> {
    if (notification.readAt) {
      return;
    }
    const updated = await this.notificationsService.markRead(notification.id);
    this.notifications.set(this.notifications().map((n) => (n.id === updated.id ? updated : n)));
  }

  /** Marks every unread notification in a group (they all say the same thing). */
  async markGroupRead(group: NotificationGroup): Promise<void> {
    const unread = this.notifications().filter((n) => group.ids.includes(n.id) && !n.readAt);
    await Promise.all(unread.map((n) => this.markRead(n)));
  }

  async markAllRead(): Promise<void> {
    if (this.markingAll() || this.unreadCount() === 0) {
      return;
    }
    this.markingAll.set(true);
    try {
      await this.notificationsService.markAllRead();
      const now = new Date().toISOString();
      this.notifications.set(
        this.notifications().map((n) => (n.readAt ? n : { ...n, readAt: now })),
      );
    } catch {
      this.loadError.set('No se pudieron marcar como leídas.');
    } finally {
      this.markingAll.set(false);
    }
  }

  private async reload(): Promise<void> {
    try {
      this.notifications.set(await this.notificationsService.list());
      this.loadError.set(null);
    } catch {
      this.loadError.set('No se pudieron cargar las notificaciones.');
    }
  }
}
