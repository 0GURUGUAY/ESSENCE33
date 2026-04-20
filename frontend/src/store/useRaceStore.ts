import { create } from "zustand";

import type { AppSnapshot } from "@essence33/shared";

export type PlacementMode =
  | "committeeBoatA"
  | "committeeBoatB"
  | `courseBuoy${number}`
  | `finishBuoy${number}`
  | null;

type RaceStore = {
  connected: boolean;
  snapshot: AppSnapshot | null;
  placementMode: PlacementMode;
  setConnected: (connected: boolean) => void;
  setSnapshot: (snapshot: AppSnapshot) => void;
  setPlacementMode: (placementMode: PlacementMode) => void;
};

export const useRaceStore = create<RaceStore>((set) => ({
  connected: false,
  snapshot: null,
  placementMode: null,
  setConnected: (connected) => set({ connected }),
  setSnapshot: (snapshot) => set({ snapshot }),
  setPlacementMode: (placementMode) => set({ placementMode }),
}));
