import { useEffect, useMemo, useState } from "react";

import { normalizeStartLine, type BoatPolarData, type GeoPoint, type StartLine } from "@essence33/shared";

import { ControlPanel, pushBoatPosition, pushStartLine } from "./components/ControlPanel";
import { CoursePlanCard } from "./components/CoursePlanCard";
import { MapView } from "./components/MapView";
import { PolarTab } from "./components/PolarTab";
import { StatusCard } from "./components/StatusCard";
import { useRealtimeState } from "./hooks/useRealtimeState";
import { useRaceStore } from "./store/useRaceStore";
import frontendPackage from "../package.json";

export type AppTab = "initialisation" | "course" | "polaire";

function smallestAngleDegrees(a: number, b: number): number {
  const diff = Math.abs(((a % 360) + 360) % 360 - (((b % 360) + 360) % 360));
  return diff > 180 ? 360 - diff : diff;
}

function startLineSignature(startLine: StartLine | null | undefined): string {
  const normalized = normalizeStartLine(startLine);
  return JSON.stringify(normalized);
}

export default function App() {
  const appVersion = frontendPackage.version;
  const apiBaseUrl = useRealtimeState();
  const connected = useRaceStore((state) => state.connected);
  const snapshot = useRaceStore((state) => state.snapshot);
  const placementMode = useRaceStore((state) => state.placementMode);
  const setPlacementMode = useRaceStore((state) => state.setPlacementMode);
  const [pendingLine, setPendingLine] = useState<StartLine>(normalizeStartLine());
  const [initialEtaToLineSeconds, setInitialEtaToLineSeconds] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("initialisation");
  const [trackResetToken, setTrackResetToken] = useState(0);
  const [lastStartLineSignature, setLastStartLineSignature] = useState(startLineSignature(null));

  useEffect(() => {
    if (initialEtaToLineSeconds == null && snapshot?.metrics.timeToLineSeconds != null) {
      setInitialEtaToLineSeconds(snapshot.metrics.timeToLineSeconds);
    }
  }, [initialEtaToLineSeconds, snapshot?.metrics.timeToLineSeconds]);

  useEffect(() => {
    if (!snapshot?.startLine) {
      return;
    }

    const signature = startLineSignature(snapshot.startLine);
    if (signature === lastStartLineSignature) {
      return;
    }

    setLastStartLineSignature(signature);
    setPendingLine(normalizeStartLine(snapshot.startLine));
  }, [lastStartLineSignature, snapshot?.startLine]);

  const effectiveStartLine = useMemo(
    () =>
      normalizeStartLine({
        committeeBoatA: snapshot?.startLine.committeeBoatA ?? pendingLine.committeeBoatA ?? null,
        committeeBoatB: snapshot?.startLine.committeeBoatB ?? pendingLine.committeeBoatB ?? null,
        courseBuoys: pendingLine.courseBuoys.map(
          (buoy, index) => snapshot?.startLine.courseBuoys[index] ?? buoy ?? null,
        ),
        finishBuoys: pendingLine.finishBuoys.map(
          (buoy, index) => snapshot?.startLine.finishBuoys[index] ?? buoy ?? null,
        ),
      }),
    [
      pendingLine.committeeBoatA,
      pendingLine.committeeBoatB,
      pendingLine.courseBuoys,
      pendingLine.finishBuoys,
      snapshot?.startLine.committeeBoatA,
      snapshot?.startLine.committeeBoatB,
      snapshot?.startLine.courseBuoys,
      snapshot?.startLine.finishBuoys,
    ],
  );

  const handleMapPointSelected = async (point: GeoPoint) => {
    if (placementMode === "committeeBoatA") {
      const nextLine = normalizeStartLine({
        ...effectiveStartLine,
        committeeBoatA: point,
      });

      setPendingLine(nextLine);
      setPlacementMode(null);

      await pushStartLine(apiBaseUrl, nextLine);

      return;
    }

    if (placementMode === "committeeBoatB") {
      const nextLine = normalizeStartLine({
        ...effectiveStartLine,
        committeeBoatB: point,
      });

      setPendingLine(nextLine);
      setPlacementMode(null);

      await pushStartLine(apiBaseUrl, nextLine);

      return;
    }

    if (placementMode?.startsWith("courseBuoy")) {
      const buoyIndex = Number(placementMode.replace("courseBuoy", ""));
      const nextCourseBuoys = [...effectiveStartLine.courseBuoys];
      nextCourseBuoys[buoyIndex] = point;
      const nextLine = normalizeStartLine({
        ...effectiveStartLine,
        courseBuoys: nextCourseBuoys,
      });

      setPendingLine(nextLine);
      setPlacementMode(null);

      await pushStartLine(apiBaseUrl, nextLine);

      return;
    }

    if (placementMode?.startsWith("finishBuoy")) {
      const buoyIndex = Number(placementMode.replace("finishBuoy", ""));
      const nextFinishBuoys = [...effectiveStartLine.finishBuoys];
      nextFinishBuoys[buoyIndex] = point;
      const nextLine = normalizeStartLine({
        ...effectiveStartLine,
        finishBuoys: nextFinishBuoys,
      });

      setPendingLine(nextLine);
      setPlacementMode(null);

      await pushStartLine(apiBaseUrl, nextLine);

      return;
    }

    await pushBoatPosition(apiBaseUrl, point);
  };

  const handlePolarDataUpdate = async (polarTable: Record<number, Record<number, number>>) => {
    try {
      const polarData = {
        sailConfigs: snapshot?.boatPolarData?.sailConfigs ?? [],
        activeSailConfigIndex: snapshot?.boatPolarData?.activeSailConfigIndex ?? 0,
      };
      if (polarData.sailConfigs[polarData.activeSailConfigIndex]) {
        polarData.sailConfigs[polarData.activeSailConfigIndex].polarTable = polarTable;
      }
      const response = await fetch(`${apiBaseUrl}/api/config/polar-data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(polarData),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (error) {
      console.error("Failed to update polar data:", error);
    }
  };

  const handleFullBoatPolarDataUpdate = async (boatPolarData: BoatPolarData) => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/config/polar-data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(boatPolarData),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (error) {
      console.error("Failed to update full boat polar data:", error);
    }
  };

  const handleSailConfigChange = async (index: number) => {
    try {
      const current = snapshot?.boatPolarData;
      if (!current) {
        return;
      }

      const nextIndex = Math.max(0, Math.min(current.sailConfigs.length - 1, index));
      const response = await fetch(`${apiBaseUrl}/api/config/polar-data`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sailConfigs: current.sailConfigs,
          activeSailConfigIndex: nextIndex,
        }),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (error) {
      console.error("Failed to change sail config:", error);
    }
  };

  const currentTrueWindAngle =
    snapshot?.boatState && snapshot?.wind
      ? smallestAngleDegrees(snapshot.boatState.heading, snapshot.wind.direction)
      : null;

  return (
    <main className="app-shell">
      <header className="hero-banner">
        <div className="hero-banner__content">
          <p className="hero-banner__eyebrow">ESSENCE33</p>
          <h1>LARGO PROJECT</h1>
          <p className="hero-banner__subtitle">
            {(snapshot?.raceState.regattaName ?? "Regate_Entrainement") +
              " - Assistant de depart pour une lecture immediate du timing, de la ligne et de la trajectoire d'approche."}
          </p>
        </div>
      </header>
      <section className="dashboard">
        <div className="dashboard-main">
          {activeTab === "polaire" ? (
            <PolarTab 
              boatPolarData={snapshot?.boatPolarData ?? null}
              onSailConfigChange={handleSailConfigChange}
              onPolarDataUpdate={handlePolarDataUpdate}
              onFullBoatPolarDataUpdate={handleFullBoatPolarDataUpdate}
              currentBoatSpeed={snapshot?.boatState?.speed ?? null}
              currentWindSpeed={snapshot?.wind?.speed ?? null}
              currentTrueWindAngle={currentTrueWindAngle}
            />
          ) : (
            <>
              <StatusCard
                connected={connected}
                metrics={snapshot?.metrics ?? null}
                initialEtaToLineSeconds={initialEtaToLineSeconds}
              />
              <MapView
                apiBaseUrl={apiBaseUrl}
                boatState={snapshot?.boatState ?? null}
                startLine={effectiveStartLine}
                targetPoint={snapshot?.metrics.targetPoint ?? null}
                prestartTrace={snapshot?.metrics.prestartTrace ?? []}
                optimalRoute={snapshot?.coursePlan?.optimalRoute ?? []}
                activeRouteTarget={snapshot?.coursePlan?.activeRouteTarget ?? null}
                placementMode={placementMode}
                marine={snapshot?.marine ?? null}
                trackResetToken={trackResetToken}
                onMapPointSelected={handleMapPointSelected}
                onStartLineChanged={async (newLine) => {
                  const normalizedLine = normalizeStartLine(newLine);
                  setPendingLine(normalizedLine);
                  await pushStartLine(apiBaseUrl, normalizedLine);
                }}
              />
              {activeTab === "course" ? <CoursePlanCard coursePlan={snapshot?.coursePlan ?? null} /> : null}
            </>
          )}
        </div>
        <ControlPanel
          activeTab={activeTab}
          onTabChange={setActiveTab}
          apiBaseUrl={apiBaseUrl}
          boatState={snapshot?.boatState ?? null}
          simulation={snapshot?.simulation ?? null}
          startLine={effectiveStartLine}
          regattaName={snapshot?.raceState.regattaName ?? ""}
          marine={snapshot?.marine ?? null}
          wind={snapshot?.wind ?? null}
          onResetBoatTrack={() => setTrackResetToken((prev) => prev + 1)}
          onSelectPlacement={setPlacementMode}
        />
      </section>
      <footer className="app-footer">
        <p>
          <strong>ESSENCE33</strong>
          <span className="app-footer__version">v{appVersion}</span>
          <span className={`app-footer__status ${connected ? "is-connected" : "is-disconnected"}`}>
            {connected ? "Connected" : "Disconnected"}
          </span>
          <span className="app-footer__copyright">Copyright © Max Patissier</span>
        </p>
      </footer>
    </main>
  );
}
