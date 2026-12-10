'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  PROTECTED_ROUTES,
  matchesProtectedRoute,
} from '../constants/protectedRoutes';
import { ROUTES } from '../constants/routes';
import { SHARED_KEYS } from '../constants/sharedKeys';
import { extractAndStoreUrlParams } from '../utils/Helper';

// This controls page rendering only. Token validity and permissions are checked
// by the backend; a cookie or a token's presence is not proof of authentication.
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [authorizedLocations, setAuthorizedLocations] = useState<string[]>([]);
  const requiresAuth = pathname
    ? matchesProtectedRoute(pathname, PROTECTED_ROUTES)
    : false;
  const location = `${pathname}?${searchParams?.toString() ?? ''}`;

  useEffect(() => {
    if (!pathname || !requiresAuth) {
      setAuthorizedLocations([]);
      return;
    }

    const checkAccess = () => {
      try {
        const token = localStorage.getItem(SHARED_KEYS.ACCESS_TOKEN)?.trim();
        if (token && token !== 'null' && token !== 'undefined') {
          // URL cleanup belongs to this same handoff. Accept both addresses so
          // removing the token does not unmount and restart the private page.
          const cleanedLocation =
            window.location.pathname === pathname
              ? `${pathname}?${new URLSearchParams(window.location.search).toString()}`
              : location;
          setAuthorizedLocations([location, cleanedLocation]);
          return;
        }
      } catch {
        // Unavailable browser storage cannot establish a browser session.
      }
      setAuthorizedLocations([]);
      router.replace(ROUTES.LOGIN);
    };

    // Finish URL handoff initialization before any private page effects run.
    // Do this once per navigation, never during cross-tab logout handling.
    extractAndStoreUrlParams();
    checkAccess();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === SHARED_KEYS.ACCESS_TOKEN) {
        checkAccess();
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [pathname, requiresAuth, location, router]);

  if (!pathname || (requiresAuth && !authorizedLocations.includes(location)))
    return null;
  return <>{children}</>;
}
