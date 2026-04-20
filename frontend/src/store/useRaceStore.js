import { create } from "zustand";
export const useRaceStore = create((set) => ({
    connected: false,
    snapshot: null,
    placementMode: null,
    setConnected: (connected) => set({ connected }),
    setSnapshot: (snapshot) => set({ snapshot }),
    setPlacementMode: (placementMode) => set({ placementMode }),
}));
