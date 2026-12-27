import { create } from "zustand";

export type NavTab = "ward" | "alarms" | "analytics" | "admin";
export type ViewMode = "3d" | "cards" | "table" | "floorplan";
export type BedFilter = "all" | "attention" | "critical" | "offline" | "empty";

interface UiState {
  nightMode: boolean;
  audioMuted: boolean;
  activeTab: NavTab;
  viewMode: ViewMode;
  filter: BedFilter;
  search: string;
  selectedBedId: number | null;
  simDockOpen: boolean;
  toggleNightMode: () => void;
  toggleAudioMuted: () => void;
  setActiveTab: (tab: NavTab) => void;
  setViewMode: (mode: ViewMode) => void;
  setFilter: (filter: BedFilter) => void;
  setSearch: (q: string) => void;
  setSelectedBedId: (id: number | null) => void;
  setSimDockOpen: (open: boolean) => void;
}

const storedNight =
  typeof window !== "undefined" && window.localStorage.getItem("ds_night") === "true";

export const useUiStore = create<UiState>((set) => ({
  nightMode: storedNight,
  audioMuted: false,
  activeTab: "ward",
  viewMode: import.meta.env.MODE === "demo" ? "3d" : "cards",
  filter: "all",
  search: "",
  selectedBedId: null,
  simDockOpen: true,
  toggleNightMode: () =>
    set((s) => {
      const next = !s.nightMode;
      window.localStorage.setItem("ds_night", String(next));
      return { nightMode: next };
    }),
  toggleAudioMuted: () => set((s) => ({ audioMuted: !s.audioMuted })),
  setActiveTab: (activeTab) => set({ activeTab }),
  setViewMode: (viewMode) => set({ viewMode }),
  setFilter: (filter) => set({ filter }),
  setSearch: (search) => set({ search }),
  setSelectedBedId: (selectedBedId) => set({ selectedBedId }),
  setSimDockOpen: (simDockOpen) => set({ simDockOpen }),
}));
