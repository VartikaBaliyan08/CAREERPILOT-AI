// ============================================================================
// CareerPilot AI — Global App Store (zustand)
// ============================================================================
// Holds the active view (hash-synced SPA navigation) and the mobile sidebar
// drawer state. Navigation between the 13 views happens through setView, which
// mirrors the selection into the URL hash so links stay shareable.
// ============================================================================

import { create } from "zustand";
import { hashForView, viewIdFromHash } from "@/lib/navigation";
import type { ViewId } from "@/lib/types";

interface AppState {
  currentView: ViewId;
  /** Mobile navigation drawer visibility. */
  sidebarOpen: boolean;
  /** Switch views and mirror the selection into window.location.hash. */
  setView: (id: ViewId) => void;
  setSidebarOpen: (open: boolean) => void;
  /** Re-read the current URL hash and apply it as the active view. */
  syncFromHash: () => void;
}

export const useAppStore = create<AppState>()((set, get) => ({
  currentView: "dashboard",
  sidebarOpen: false,
  setView: (id) => {
    if (typeof window !== "undefined") {
      window.location.hash = hashForView(id);
    }
    // Navigating always closes the mobile drawer.
    set({ currentView: id, sidebarOpen: false });
  },
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  syncFromHash: () => {
    if (typeof window === "undefined") return;
    const id = viewIdFromHash(window.location.hash);
    if (id && id !== get().currentView) {
      set({ currentView: id });
    }
  },
}));
