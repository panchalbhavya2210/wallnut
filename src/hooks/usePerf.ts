import { perf } from '@/utils/perf';

/** Increments the dev-only render counter for a screen/component. */
export function usePerfRender(name: string): void {
  if (perf.enabled) perf.render(name);
}
