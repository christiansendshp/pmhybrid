import { Component, ElementRef, computed, inject, viewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { actorKindLabel } from '../../core/actor-kind.js';
import { AuthService } from '../../core/auth.service.js';
import { ThemeService } from '../../core/theme.service.js';
import { ScrollCue, showWhenActive } from '../../shared/scroll-cue';
import { NotificationsMenu } from './notifications-menu.js';

interface NavItem {
  label: string;
  path: string;
}

/**
 * The one frame around every signed-in route (brief §21, §30): primary
 * navigation, the notifications, who is signed in, and sign-out. `/login` renders outside it.
 */
@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    ScrollCue,
    NotificationsMenu,
  ],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
})
export class AppShell {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  readonly themeService = inject(ThemeService);

  private readonly baseNav: readonly NavItem[] = [
    { label: 'Panel', path: '/dashboard' },
    { label: 'Mis proyectos', path: '/projects' },
    { label: 'Carga de trabajo', path: '/workload' },
    { label: 'Equipo', path: '/team' },
    { label: 'Roles', path: '/roles' },
  ];
  /** The application's own settings are for whoever may change them (Roadmap GAP-39b); the server decides all the same. */
  readonly navItems = computed<readonly NavItem[]>(() =>
    this.authService.hasGlobalPermission('settings.manage')
      ? [...this.baseNav, { label: 'Configuración', path: '/settings' }]
      : this.baseNav,
  );

  readonly currentActor = this.authService.currentActor;
  readonly actorKindLabel = computed(() => actorKindLabel(this.currentActor()?.kind ?? ''));

  readonly showWhenActive = showWhenActive;

  /** A plain `#main` link would be resolved against `<base href>` and trigger a route change. */
  skipToContent(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  async signOut(): Promise<void> {
    this.authService.logout();
    await this.router.navigateByUrl('/login');
  }
}
