import { useEffect } from "react";
import { io } from "socket.io-client";

import type { AppSnapshot } from "@essence33/shared";

import { useRaceStore } from "../store/useRaceStore";

const apiBaseUrl = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export function useRealtimeState(): string {
  const setConnected = useRaceStore((state) => state.setConnected);
  const setSnapshot = useRaceStore((state) => state.setSnapshot);

  useEffect(() => {
    fetch(`${apiBaseUrl}/api/state`)
      .then((response) => response.json())
      .then((snapshot: AppSnapshot) => {
        setSnapshot(snapshot);
      })
      .catch(() => {
        setConnected(false);
      });

    const socket = io(apiBaseUrl, {
      transports: ["websocket"],
    });

    socket.on("connect", () => {
      setConnected(true);
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    socket.on("state:update", (snapshot: AppSnapshot) => {
      setSnapshot(snapshot);
    });

    return () => {
      socket.disconnect();
    };
  }, [setConnected, setSnapshot]);

  return apiBaseUrl;
}
