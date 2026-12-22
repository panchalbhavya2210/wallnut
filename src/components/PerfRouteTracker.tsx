import { useEffect, useRef } from 'react';
import { usePathname } from 'expo-router';

import { perf } from '@/utils/perf';

/** Records route change intervals in dev perf stats (no UI impact). */
export function PerfRouteTracker() {
  const pathname = usePathname();
  const lastRef = useRef<{ path: string; at: number } | null>(null);
  useEffect(() => {
    const now = perf.now();
    if (lastRef.current && lastRef.current.path !== pathname) {
      perf.record('navigation.routeChange', now - lastRef.current.at, 'navigation', pathname);
    }
    lastRef.current = { path: pathname, at: now };
  }, [pathname]);
  return null;
}
