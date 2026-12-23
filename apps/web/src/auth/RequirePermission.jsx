import { Outlet } from 'react-router-dom';
import { Alert } from '@mantine/core';
import { errorMessages } from '../lib/errorMessages.js';
import { useAuth } from './AuthContext.js';

/**
 * Renders the child routes only for users holding `permission`, or any of `anyOf` (the server
 * enforces it too).
 */
export function RequirePermission({ permission, anyOf }) {
  const { can } = useAuth();
  const allowed = anyOf ? anyOf.some((p) => can(p)) : can(permission);
  if (!allowed) return <Alert color="yellow">{errorMessages.FORBIDDEN}</Alert>;
  return <Outlet />;
}
