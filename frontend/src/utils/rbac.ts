import type { OrgRole } from '@/types/apex';

const WRITE_ROLES = new Set<OrgRole>(['OWNER', 'ADMIN', 'DEVELOPER', 'ENGINEER']);
const ADMIN_ROLES = new Set<OrgRole>(['OWNER', 'ADMIN']);
const APPROVAL_ROLES = new Set<OrgRole>(['OWNER', 'ADMIN', 'REVIEWER']);

export function canManageProjects(role?: OrgRole | null): boolean {
  return Boolean(role && WRITE_ROLES.has(role));
}

export function canDeleteResource(role?: OrgRole | null): boolean {
  return Boolean(role && ADMIN_ROLES.has(role));
}

export function canTriggerExecution(role?: OrgRole | null): boolean {
  return Boolean(role && WRITE_ROLES.has(role));
}

export function canApproveAction(role?: OrgRole | null): boolean {
  return Boolean(role && APPROVAL_ROLES.has(role));
}
