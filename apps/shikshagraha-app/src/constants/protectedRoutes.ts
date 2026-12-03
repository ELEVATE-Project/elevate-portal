import { ROUTES } from './routes';

// All private pages share the browser-token guard, including URL handoffs.
// Backend APIs remain responsible for validating tokens and permissions.
export const PROTECTED_ROUTES = [
  ROUTES.HOME,
  ROUTES.ACCOUNT,
  ROUTES.PROFILE,
  ROUTES.PROFILE_EDIT,
  ROUTES.TERMS,
  ROUTES.QR_SCANNER,
];

export const matchesProtectedRoute = (
  pathname: string,
  routes: readonly string[]
) =>
  routes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
