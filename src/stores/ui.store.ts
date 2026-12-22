import { create } from 'zustand';
import { perf } from '@/utils/perf';

/** Drawer open intent timestamp for dev perf timing. */
export let drawerOpenIntentAt: number | null = null;
export function markDrawerOpenIntent(): void {
  drawerOpenIntentAt = perf.now();
  perf.mark('drawer.open-intent');
}
export function consumeDrawerOpenIntent(): number | null {
  return drawerOpenIntentAt;
}

export interface ToastMessage {
  id: number;
  /** The message body. Renders as the muted detail line when `title` is set. */
  text: string;
  /** Optional heading — makes "what happened" instant to read. */
  title?: string;
  tone: 'neutral' | 'positive' | 'negative';
  actionLabel?: string;
  onAction?: () => void;
  /** Auto-dismiss delay in ms (the toast shows a countdown for it). */
  durationMs: number;
}

/** Per-call tweaks for the toast helpers. */
export interface ToastOptions {
  /** Heading line; `text` then renders as the muted detail beneath it. */
  title?: string;
  durationMs?: number;
}

const TOAST_BASE_MS = 3400;
/** Undo/action toasts linger — you need time to actually hit Undo. */
const TOAST_ACTION_MS = 6500;
/** Errors you should be able to finish reading. */
const TOAST_ERROR_MS = 5200;

interface UiState {
  toasts: ToastMessage[];
  /** ids currently selected in multi-select mode on the transactions screen. */
  selectionMode: boolean;
  selectedIds: string[];
  /** Filter sheet visibility + committed filter state live on the screen. */
  filterSheetOpen: boolean;
  dashboardEditing: boolean;
  /**
   * True while a chart is being scrubbed. Scroll screens disable their
   * ScrollView so a horizontal scrub never turns into a page scroll.
   */
  chartScrubbing: boolean;
  /** Account scope on Home: null = every account. */
  accountScopeId: string | null;
  /** Root-level drawer overlay, used on screens outside the drawer shell. */
  drawerOpen: boolean;
  /** Root-level notification panel (one instance, behind the header bell). */
  notificationsOpen: boolean;
  /** Native drawer state, mirrored here so the root back handler can defer. */
  nativeDrawerOpen: boolean;
  /** Last selected primary tab, preserved when screens are pushed. */
  activeTabKey: 'home' | 'transactions' | 'budgets' | 'insights';

  setSelectionMode: (enabled: boolean) => void;
  toggleSelected: (id: string) => void;
  setSelected: (ids: string[]) => void;
  clearSelection: () => void;
  setFilterSheetOpen: (open: boolean) => void;
  setDashboardEditing: (editing: boolean) => void;
  setChartScrubbing: (scrubbing: boolean) => void;
  setAccountScope: (accountId: string | null) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  openNotifications: () => void;
  closeNotifications: () => void;
  setNativeDrawerOpen: (open: boolean) => void;
  setActiveTabKey: (key: 'home' | 'transactions' | 'budgets' | 'insights') => void;
  showToast: (toast: Omit<ToastMessage, 'id' | 'durationMs'> & { durationMs?: number }) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useUiStore = create<UiState>((set, get) => ({
  toasts: [],
  selectionMode: false,
  selectedIds: [],
  filterSheetOpen: false,
  dashboardEditing: false,
  chartScrubbing: false,
  accountScopeId: null,
  drawerOpen: false,
  notificationsOpen: false,
  nativeDrawerOpen: false,
  activeTabKey: 'home',

  setSelectionMode: (enabled) =>
    set({ selectionMode: enabled, selectedIds: enabled ? get().selectedIds : [] }),
  toggleSelected: (id) =>
    set((state) => ({
      selectedIds: state.selectedIds.includes(id)
        ? state.selectedIds.filter((x) => x !== id)
        : [...state.selectedIds, id],
    })),
  setSelected: (ids) => set({ selectedIds: ids }),
  clearSelection: () => set({ selectionMode: false, selectedIds: [] }),
  setFilterSheetOpen: (open) => set({ filterSheetOpen: open }),
  setDashboardEditing: (editing) => set({ dashboardEditing: editing }),
  setChartScrubbing: (scrubbing) => {
    if (get().chartScrubbing !== scrubbing) set({ chartScrubbing: scrubbing });
  },
  setAccountScope: (accountId) => set({ accountScopeId: accountId }),
  openDrawer: () => {
    markDrawerOpenIntent();
    set({ drawerOpen: true });
  },
  closeDrawer: () => {
    perf.mark('drawer.close-intent');
    set({ drawerOpen: false });
  },
  openNotifications: () => set({ notificationsOpen: true }),
  closeNotifications: () => set({ notificationsOpen: false }),
  setNativeDrawerOpen: (open) => {
    if (get().nativeDrawerOpen !== open) set({ nativeDrawerOpen: open });
  },
  setActiveTabKey: (key) => {
    if (get().activeTabKey !== key) set({ activeTabKey: key });
  },

  showToast: (toast) => {
    const id = ++toastId;
    const durationMs =
      toast.durationMs ??
      (toast.onAction ? TOAST_ACTION_MS : toast.tone === 'negative' ? TOAST_ERROR_MS : TOAST_BASE_MS);
    set((state) => ({ toasts: [...state.toasts.slice(-2), { ...toast, id, durationMs }] }));
    // Undo toasts auto-dismiss too — they used to sit there until tapped.
    setTimeout(() => get().dismissToast(id), durationMs);
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  show(text: string, tone: ToastMessage['tone'] = 'neutral', options: ToastOptions = {}) {
    useUiStore.getState().showToast({ text, tone, ...options });
  },
  undo(text: string, onAction: () => void, options: ToastOptions = {}) {
    useUiStore.getState().showToast({ text, tone: 'neutral', actionLabel: 'Undo', onAction, ...options });
  },
  error(text: string, options: ToastOptions = {}) {
    useUiStore.getState().showToast({ text, tone: 'negative', ...options });
  },
  success(text: string, options: ToastOptions = {}) {
    useUiStore.getState().showToast({ text, tone: 'positive', ...options });
  },
};
