/**
 * The people the UI e2e suite plays (Roadmap TEST-02b). The demo admin comes
 * from the seed (`apps/api/prisma/demo-credentials.ts`, a documented dev-only
 * login); the others are created through the Team page by the setup project
 * and given their project roles through the UI, as a person would.
 *
 * Their passwords are test values for the suite's own local database
 * (`pmhybrid_e2e_ui`), never used anywhere else.
 */

export type RoleKey = 'admin' | 'pm' | 'dev' | 'qa' | 'viewer' | 'outsider';

export type ProjectRoleName =
  'OWNER' | 'PROJECT_ADMIN' | 'PROJECT_MANAGER' | 'DEVELOPER' | 'QA' | 'VIEWER' | 'AI_AGENT';

export interface Persona {
  key: RoleKey;
  displayName: string;
  email: string;
  password: string;
  /** Project id -> the project role the persona holds there. */
  grants: Record<string, ProjectRoleName>;
}

export const WEBSITE = { id: 'demo-website-relaunch', name: 'Website Relaunch' } as const;
export const MOBILE = { id: 'demo-mobile-app', name: 'Mobile App Revamp' } as const;
export const SELF = { id: 'pmhybrid-self', name: 'PM Hub (this repo)' } as const;

const E2E_PASSWORD = 'E2e-clave-local-2026';

export const PERSONAS: Record<RoleKey, Persona> = {
  admin: {
    key: 'admin',
    displayName: 'Demo Human',
    email: 'demo-human@pmhybrid.local',
    password: 'demo1234',
    grants: {}, // OWNER of every demo project and global ADMIN, from the seed
  },
  pm: {
    key: 'pm',
    displayName: 'Paula Gestora',
    email: 'e2e-pm@pmhybrid.local',
    password: E2E_PASSWORD,
    grants: { [WEBSITE.id]: 'PROJECT_MANAGER', [MOBILE.id]: 'PROJECT_MANAGER' },
  },
  dev: {
    key: 'dev',
    displayName: 'Diego Desarrollo',
    email: 'e2e-dev@pmhybrid.local',
    password: E2E_PASSWORD,
    grants: { [WEBSITE.id]: 'DEVELOPER', [MOBILE.id]: 'DEVELOPER' },
  },
  qa: {
    key: 'qa',
    displayName: 'Quimey Calidad',
    email: 'e2e-qa@pmhybrid.local',
    password: E2E_PASSWORD,
    grants: { [WEBSITE.id]: 'QA', [MOBILE.id]: 'QA' },
  },
  viewer: {
    key: 'viewer',
    displayName: 'Valeria Lectora',
    email: 'e2e-viewer@pmhybrid.local',
    password: E2E_PASSWORD,
    grants: { [WEBSITE.id]: 'VIEWER', [MOBILE.id]: 'VIEWER' },
  },
  outsider: {
    key: 'outsider',
    displayName: 'Oscar Externo',
    email: 'e2e-outsider@pmhybrid.local',
    password: E2E_PASSWORD,
    // Member of Mobile App only: Website Relaunch must stay out of sight.
    grants: { [MOBILE.id]: 'DEVELOPER' },
  },
};

/** The personas the setup project creates through the UI (every one but the seeded admin). */
export const CREATED_PERSONAS: Persona[] = (['pm', 'dev', 'qa', 'viewer', 'outsider'] as const).map(
  (key) => PERSONAS[key],
);

/** The seeded actors, kept by every reset. */
export const SEEDED_EMAILS = [
  'demo-human@pmhybrid.local',
  'demo-agent@pmhybrid.local',
  'ana@pmhybrid.local',
  'codex@pmhybrid.local',
];
