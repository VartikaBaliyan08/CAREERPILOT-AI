// ============================================================================
// CareerPilot AI — Interview UI Store (zustand)
// ============================================================================
// In-memory coordination between the Interview Setup, Question Generator and
// Interview Room views: which session the room should open. Persisted to
// sessionStorage so a reload inside the room keeps its context.
// ============================================================================

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface InterviewUiState {
  /** The session opened in the Interview Room; null → room shows the picker. */
  activeInterviewId: string | null;
  setActiveInterviewId: (id: string | null) => void;
}

export const useInterviewUiStore = create<InterviewUiState>()(
  persist(
    (set) => ({
      activeInterviewId: null,
      setActiveInterviewId: (id) => set({ activeInterviewId: id }),
    }),
    {
      name: "careerpilot-interview-ui",
      storage: createJSONStorage(() => sessionStorage),
    }
  )
);
