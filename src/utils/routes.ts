/**
 * Navigation route helpers (DESIGN.md §06).
 *
 * The bottom navigation bar is preserved on pushed screens; only full-screen
 * modal tasks (composer, quick entry, import/data, multi-step editors,
 * onboarding) cover it and provide their own Close/Back affordance.
 */

/** Content height of the persistent bottom bar (minimum 72 + Add margin). */
export const BOTTOM_NAV_HEIGHT = 84;

/** Shell destinations owned by the primary navigation. */
export const PRIMARY_ROUTES = ['/', '/transactions', '/budgets', '/analytics'] as const;

export type PrimaryTabKey = 'home' | 'transactions' | 'budgets' | 'insights';

export function isPrimaryRoute(pathname: string): boolean {
  return PRIMARY_ROUTES.some((route) =>
    route === '/'
      ? pathname === '/' || pathname === '/index'
      : pathname === route || pathname.startsWith(`${route}/`),
  );
}

/** Full-screen flows that cover the navigation bar with Close/Back. */
export function isImmersiveRoute(pathname: string): boolean {
  return (
    pathname.startsWith('/transaction/new') ||
    pathname.startsWith('/quick-entry') ||
    pathname.startsWith('/onboarding') ||
    pathname.startsWith('/data') ||
    pathname.startsWith('/import/') ||
    pathname.startsWith('/shared/expense/new') ||
    pathname.startsWith('/debt/new')
  );
}

/** Whether the root bottom bar should be visible on this route. */
export function shouldShowBottomNav(pathname: string): boolean {
  return !isImmersiveRoute(pathname);
}

/** Maps a route to the primary tab that owns it (for selected state). */
export function primaryTabForPath(pathname: string): PrimaryTabKey | null {
  if (pathname === '/' || pathname === '/index') return 'home';
  if (pathname.startsWith('/transactions') || pathname.startsWith('/transaction/')) return 'transactions';
  if (pathname.startsWith('/budgets') || pathname.startsWith('/budget/')) return 'budgets';
  if (
    pathname.startsWith('/analytics') ||
    pathname.startsWith('/category/') ||
    pathname.startsWith('/category-trends') ||
    pathname.startsWith('/merchant/') ||
    pathname.startsWith('/reports')
  ) {
    return 'insights';
  }
  return null;
}
