/**
 * The seeded project the specs of a board read (Roadmap GAP-56). Its tasks come
 * from apps/api/prisma/seed.ts, so they are there on a database that has only
 * been seeded. This repository's own project (`pmhybrid-self`) has none until it
 * is synchronized, which CI never does, and what it holds then is whatever the
 * Roadmap of the day says.
 */
export const SEEDED_BOARD = {
  id: 'demo-website-relaunch',
  name: 'Website Relaunch',
  /** One of its tasks, and a word of its title. */
  taskId: 'demo-website-relaunch-task-wr-3',
  taskTitle: 'Build design system',
  searchWord: 'design',
} as const;
