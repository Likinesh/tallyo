import { create } from 'zustand';
import { toLocalDateString, toMonthKey } from '@tallyo/core';
import type { SyncStatusSnapshot } from '@tallyo/sync';

/** Navigation tabs shared across Desktop and Mobile clients. */
export type TallyoTab =
  | 'canvas'
  | 'dashboard'
  | 'inbox'
  | 'transactions'
  | 'accounts'
  | 'budgets'
  | 'categories'
  | 'goals'
  | 'housing'
  | 'calendar'
  | 'cashflow'
  | 'vault'
  | 'insights'
  | 'reports'
  | 'forecast'
  | 'anomalies'
  | 'subscriptions'
  | 'import-export'
  | 'sync-backup'
  | 'finance-chat'
  | 'settings';

/** UI theme preference. */
export type ThemeMode = 'light' | 'dark' | 'system';

/** Accessible text scaling multiplier. */
export type FontScale = 1 | 1.15 | 1.3;

/** Zustand UI state store shared across Tallyo clients. */
export interface UiStoreState {
  activeTab: TallyoTab;
  selectedMonth: string;
  theme: ThemeMode;
  fontScale: FontScale;
  quickAddOpen: boolean;
  searchQuery: string;
  searchAccountId: string | null;
  searchCategoryId: string | null;
  setActiveTab: (tab: TallyoTab) => void;
  setSelectedMonth: (month: string) => void;
  setTheme: (theme: ThemeMode) => void;
  setFontScale: (scale: FontScale) => void;
  setQuickAddOpen: (open: boolean) => void;
  setSearchQuery: (q: string) => void;
  setSearchAccountId: (id: string | null) => void;
  setSearchCategoryId: (id: string | null) => void;
}

function currentLocalMonth(): string {
  return toMonthKey(toLocalDateString(Date.now(), -new Date().getTimezoneOffset()));
}

/** Create or access the shared UI store. */
export const useUiStore = create<UiStoreState>((set) => ({
  activeTab: 'dashboard',
  selectedMonth: currentLocalMonth(),
  theme: 'dark',
  fontScale: 1,
  quickAddOpen: false,
  searchQuery: '',
  searchAccountId: null,
  searchCategoryId: null,
  setActiveTab: (activeTab) => set({ activeTab }),
  setSelectedMonth: (selectedMonth) => set({ selectedMonth }),
  setTheme: (theme) => set({ theme }),
  setFontScale: (fontScale) => set({ fontScale }),
  setQuickAddOpen: (quickAddOpen) => set({ quickAddOpen }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSearchAccountId: (searchAccountId) => set({ searchAccountId }),
  setSearchCategoryId: (searchCategoryId) => set({ searchCategoryId }),
}));

/** Zustand store tracking offline-first sync status for client indicators. */
export interface SyncStoreState extends SyncStatusSnapshot {
  setSnapshot: (snapshot: SyncStatusSnapshot) => void;
}

/** Shared sync indicator state store. */
export const useSyncStore = create<SyncStoreState>((set) => ({
  status: 'idle',
  lastSyncAt: null,
  pendingCount: 0,
  conflictsResolved: 0,
  consecutiveFailures: 0,
  nextRetryAt: null,
  lastError: null,
  setSnapshot: (snapshot) => set(snapshot),
}));
