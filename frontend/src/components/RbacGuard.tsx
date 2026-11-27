import React from 'react';
import { useAuthStore } from '@/stores/authStore';
import type { OrgRole } from '@/types/apex';

const ROLE_WEIGHT: Record<OrgRole, number> = {
  OWNER: 5,
  ADMIN: 4,
  REVIEWER: 3,
  DEVELOPER: 2,
  ENGINEER: 2,
  VIEWER: 1,
};

export function hasAtLeastRole(role: OrgRole | undefined, required: OrgRole): boolean {
  if (!role) return false;
  return (ROLE_WEIGHT[role] ?? 0) >= ROLE_WEIGHT[required];
}

export function RbacGuard({
  minRole,
  fallback = null,
  children,
}: {
  minRole: OrgRole;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const role = useAuthStore((s) => s.user?.role);
  if (!hasAtLeastRole(role, minRole)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}
