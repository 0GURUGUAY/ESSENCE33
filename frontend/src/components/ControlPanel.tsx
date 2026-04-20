import { useState, type ChangeEvent } from "react";

import {
  MIN_COURSE_BUOYS,
  MIN_FINISH_BUOYS,
  haversineDistance,
  normalizeStartLine,
  type BoatState,
  type GeoPoint,
  type MarineState,
  type SimulationState,
  type StartLine,
  type WindState,
} from "@essence33/shared";

import type { PlacementMode } from "../store/useRaceStore";
import type { AppTab } from "../App";
import { RegattaInstruments } from "./RegattaInstruments";

type ControlPanelProps = {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  apiBaseUrl: string;
  boatState: BoatState | null;
  simulation: SimulationState | null;
  startLine: StartLine | null;
  regattaName: string;
  marine: MarineState;
  wind: WindState;
  onResetBoatTrack: () => void;
  onSelectPlacement: (mode: PlacementMode) => void;
};

function formatPoint(point: GeoPoint | null | undefined): string {
  return point ? `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}` : "non défini";
}

function toLocalDateTimeValue(value: string): string {
  const date = new Date(value);
  const timezoneOffset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
}

function formatDistance(value: number | null): string {
  if (value == null || !Number.isFinite(value)) {
    return "--";
  }

  return `${Math.round(value)} m`;
}

function toPoint(input: unknown): GeoPoint | null {
  if (!input || typeof input !== "object") {
    return null;
  }

  const candidate = input as Record<string, unknown>;
  const latValue = typeof candidate.lat === "number" ? candidate.lat : candidate.latitude;
  const lonValue = typeof candidate.lon === "number" ? candidate.lon : candidate.lng ?? candidate.longitude;

  if (typeof latValue !== "number" || typeof lonValue !== "number") {
    return null;
  }

  return { lat: latValue, lon: lonValue };
}

function toPointArray(input: unknown, expectedLength: number): Array<GeoPoint | null> {
  const source = Array.isArray(input) ? input : [];
  const next = source.map((entry) => toPoint(entry));

  while (next.length < expectedLength) {
    next.push(null);
  }

  return next;
}

function parseImportedStartLine(data: unknown): StartLine | null {
  if (!data || typeof data !== "object") {
    return null;
  }

  const root = data as Record<string, unknown>;
  const source = (root.startLine as Record<string, unknown> | undefined) ?? root;

  return normalizeStartLine({
    committeeBoatA: toPoint(source.committeeBoatA),
    committeeBoatB: toPoint(source.committeeBoatB),
    courseBuoys: toPointArray(source.courseBuoys ?? source.course, MIN_COURSE_BUOYS),
    finishBuoys: toPointArray(source.finishBuoys ?? source.finish, MIN_FINISH_BUOYS),
  });
}

async function postJson<T>(url: string, body: T): Promise<void> {
  await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

export function ControlPanel({
  activeTab,
  onTabChange,
  apiBaseUrl,
  boatState,
  simulation,
  startLine,
  regattaName,
  marine,
  wind,
  onResetBoatTrack,
  onSelectPlacement,
}: ControlPanelProps) {
  const defaultStartTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const [prestartMinutes, setPrestartMinutes] = useState<number>(5);
  const [importMessage, setImportMessage] = useState<string>("Aucun fichier importe ou exporte");
  const [turboSpeed, setTurboSpeed] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 10 | 20>(1);

  const distanceToCommitteeA = boatState && startLine?.committeeBoatA ? haversineDistance(boatState, startLine.committeeBoatA) : null;
  const distanceToCommitteeB = boatState && startLine?.committeeBoatB ? haversineDistance(boatState, startLine.committeeBoatB) : null;
  const courseDistances =
    startLine?.courseBuoys.map((buoy) => (boatState && buoy ? haversineDistance(boatState, buoy) : null)) ?? [];
  const finishDistances =
    startLine?.finishBuoys.map((buoy) => (boatState && buoy ? haversineDistance(boatState, buoy) : null)) ?? [];
  const simulationRunning = simulation?.isRunning ?? false;
  const launchLabel = simulationRunning ? "Simulation en cours" : "Lancer la simulation";

  const buoyRows: Array<{ label: string; point: GeoPoint | null | undefined; distance: number | null }> = [
    { label: "Comité A", point: startLine?.committeeBoatA, distance: distanceToCommitteeA },
    { label: "Comité B", point: startLine?.committeeBoatB, distance: distanceToCommitteeB },
    ...Array.from({ length: startLine?.courseBuoys.length ?? MIN_COURSE_BUOYS }, (_, index) => ({
      label: `Parcours ${index + 1}`,
      point: startLine?.courseBuoys[index],
      distance: courseDistances[index] ?? null,
    })),
    ...Array.from({ length: MIN_FINISH_BUOYS }, (_, index) => ({
      label: `Arrivée ${index + 1}`,
      point: startLine?.finishBuoys[index],
      distance: finishDistances[index] ?? null,
    })),
  ];

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const parsedStartLine = parseImportedStartLine(parsed);

      if (!parsedStartLine) {
        setImportMessage("Import refuse: format JSON invalide");
        return;
      }

      const nextRegattaName = file.name.replace(/\.[^/.]+$/, "") || "Regate_Importee";
      await pushImportedBuoysConfig(apiBaseUrl, { regattaName: nextRegattaName, startLine: parsedStartLine });
      onResetBoatTrack();
      setImportMessage(`Import OK: ${nextRegattaName}`);
    } catch {
      setImportMessage("Import refuse: lecture ou JSON invalide");
    } finally {
      event.target.value = "";
    }
  };

  const handleExportBuoys = () => {
    if (!startLine) {
      setImportMessage("Export refuse: bouees non definies");
      return;
    }

    const payload = {
      startLine: normalizeStartLine(startLine),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (regattaName || "Regate_Export").replace(/[^a-zA-Z0-9_-]/g, "_");

    link.href = objectUrl;
    link.download = `${safeName}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);

    setImportMessage(`Export OK: ${safeName}.json`);
  };

  const handleAddCourseBuoy = async () => {
    const normalized = normalizeStartLine(startLine);
    const nextLine = normalizeStartLine({
      ...normalized,
      courseBuoys: [...normalized.courseBuoys, null],
    });
    await pushStartLine(apiBaseUrl, nextLine);
    setImportMessage(`Bouée ajoutée: parcours ${nextLine.courseBuoys.length}`);
  };

  const handleRemoveCourseBuoy = async () => {
    const normalized = normalizeStartLine(startLine);
    if (normalized.courseBuoys.length <= MIN_COURSE_BUOYS) {
      setImportMessage(`Suppression impossible: minimum ${MIN_COURSE_BUOYS} bouées parcours`);
      return;
    }

    const nextBuoys = normalized.courseBuoys.slice(0, -1);
    const nextLine = normalizeStartLine({
      ...normalized,
      courseBuoys: nextBuoys,
    });
    await pushStartLine(apiBaseUrl, nextLine);
    setImportMessage(`Dernière bouée parcours supprimée`);
  };

  return (
    <aside className="panel stack-gap">
      <section className="panel-card panel-tabs">
        <button
          type="button"
          className={`tab-button ${activeTab === "initialisation" ? "is-active" : ""}`}
          onClick={() => {
            onTabChange("initialisation");
          }}
        >
          Initialisation
        </button>
        <button
          type="button"
          className={`tab-button ${activeTab === "course" ? "is-active" : ""}`}
          onClick={() => {
            onTabChange("course");
          }}
        >
          Course
        </button>
        <button
          type="button"
          className={`tab-button ${activeTab === "polaire" ? "is-active" : ""}`}
          onClick={() => {
            onTabChange("polaire");
          }}
        >
          Polaire
        </button>
      </section>

      {activeTab === "course" ? <RegattaInstruments boatState={boatState} wind={wind} /> : null}

      {activeTab === "initialisation" ? (
        <section className="panel-card stack-gap">
          <div className="panel-card__heading">
            <p className="label">Ligne de départ</p>
            <h2>Placement manuel</h2>
          </div>
          <div className="button-row">
            <button type="button" className="ghost-button" onClick={() => onSelectPlacement("committeeBoatA")}>
              Comité A
            </button>
            <button type="button" className="ghost-button" onClick={() => onSelectPlacement("committeeBoatB")}>
              Comité B
            </button>
            {Array.from({ length: startLine?.courseBuoys.length ?? MIN_COURSE_BUOYS }, (_, index) => (
              <button key={`course-place-${index}`} type="button" className="ghost-button" onClick={() => onSelectPlacement(`courseBuoy${index}`)}>
                Parcours {index + 1}
              </button>
            ))}
            <button type="button" className="ghost-button" onClick={() => onSelectPlacement("finishBuoy0")}>
              Arrivée 1
            </button>
            <button type="button" className="ghost-button" onClick={() => onSelectPlacement("finishBuoy1")}>
              Arrivée 2
            </button>
          </div>
          <div className="button-row">
            <button type="button" className="ghost-button" onClick={() => void handleAddCourseBuoy()}>
              + Bouée parcours
            </button>
            <button type="button" className="ghost-button" onClick={() => void handleRemoveCourseBuoy()}>
              - Bouée parcours
            </button>
          </div>
          <div className="buoy-table-shell">
            <table className="buoy-table">
              <thead>
                <tr>
                  <th>Bouée</th>
                  <th>Coordonnées GPS</th>
                  <th>Distance bateau</th>
                </tr>
              </thead>
              <tbody>
                {buoyRows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{formatPoint(row.point)}</td>
                    <td>{formatDistance(row.distance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {activeTab === "initialisation" ? (
        <section className="panel-card stack-gap">
          <div className="panel-card__heading">
            <p className="label">Import régate</p>
            <h2>Bouées JSON</h2>
          </div>
          <label className="field">
            <span>Fichier JSON des bouées</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => {
                void handleImportFile(event);
              }}
            />
          </label>
          <button type="button" className="ghost-button" onClick={handleExportBuoys}>
            Exporter les bouées en JSON
          </button>
          <p className="import-status">{importMessage}</p>
        </section>
      ) : null}

      {activeTab === "initialisation" ? (
        <section className="panel-card stack-gap">
          <div className="panel-card__heading">
            <p className="label">Départ officiel</p>
            <h2>Compte à rebours</h2>
          </div>
          <label className="field">
            <span>Heure du départ</span>
            <input
              type="datetime-local"
              defaultValue={toLocalDateTimeValue(defaultStartTime)}
              onChange={(event) => {
                const nextStartTime = new Date(event.target.value).toISOString();
                void postJson(`${apiBaseUrl}/api/config/race`, { startTime: nextStartTime });
              }}
            />
          </label>
        </section>
      ) : null}

      {activeTab === "course" ? (
        <section className="panel-card stack-gap">
          <div className="panel-card__heading">
            <p className="label">Simulation</p>
            <h2>Réglages du bateau</h2>
          </div>
          <label className="field field--inline-toggle">
            <span>Mode parcours auto (Bouée 1 - 2 - 3)</span>
            <input
              type="checkbox"
              checked={simulation?.autoPilotEnabled ?? true}
              onChange={(event) => {
                void postJson(`${apiBaseUrl}/api/simulation/control`, { autoPilotEnabled: event.target.checked });
              }}
            />
          </label>
          <label className="field">
            <span>Pré-positionnement avant départ</span>
            <select
              value={prestartMinutes}
              onChange={(event) => {
                setPrestartMinutes(Number(event.target.value));
              }}
            >
              <option value={2}>2 minutes</option>
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
            </select>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                void pushPrestartSetup(apiBaseUrl, prestartMinutes);
              }}
            >
              Appliquer le pré-départ
            </button>
          </label>
          <label className="field">
            <span>Vitesse (nd)</span>
            <input
              type="range"
              min="0"
              max="12"
              step="0.1"
              value={Math.min(12, (simulation?.speed ?? boatState?.speed ?? 0) / speedMultiplier)}
              onChange={(event) => {
                const base = Number(event.target.value);
                void postJson(`${apiBaseUrl}/api/simulation/control`, { speed: base * speedMultiplier });
              }}
            />
            <strong>{(boatState?.speed ?? 0).toFixed(1)} nd</strong>
            <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.4rem" }}>
              {([1, 10, 20] as const).map((mult) => (
                <button
                  key={mult}
                  type="button"
                  className={speedMultiplier === mult ? "primary-button" : "ghost-button"}
                  style={{ flex: 1, fontSize: "0.78rem", padding: "0.2rem 0.4rem" }}
                  onClick={() => {
                    setSpeedMultiplier(mult);
                    const current = simulation?.speed ?? boatState?.speed ?? 0;
                    const baseNormal = current / speedMultiplier;
                    const clamped = Math.max(0, Math.min(12, baseNormal));
                    void postJson(`${apiBaseUrl}/api/simulation/control`, { speed: clamped * mult });
                  }}
                >
                  {mult === 1 ? "× 1" : `× ${mult}`}
                </button>
              ))}
            </div>
          </label>
          <label className="field">
            <span>Cap (degrés)</span>
            <input
              type="range"
              min="0"
              max="359"
              step="1"
              value={boatState?.heading ?? 0}
              onChange={(event) => {
                void postJson(`${apiBaseUrl}/api/simulation/control`, { heading: Number(event.target.value) });
              }}
            />
            <strong>{Math.round(boatState?.heading ?? 0)}°</strong>
          </label>
          <div className="button-row">
            <button
              type="button"
              className="primary-button"
              disabled={simulationRunning}
              onClick={() => {
                void postJson(`${apiBaseUrl}/api/simulation/control`, { isRunning: true });
              }}
            >
              {launchLabel}
            </button>
            <button
              type="button"
              className="ghost-button"
              disabled={!simulationRunning}
              onClick={() => {
                void postJson(`${apiBaseUrl}/api/simulation/control`, { isRunning: false });
              }}
            >
              Pause
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                void postJson(`${apiBaseUrl}/api/simulation/stop`, {});
              }}
            >
              Arrêt
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                void postJson(`${apiBaseUrl}/api/simulation/reset`, {});
              }}
            >
              Reset simulation
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={onResetBoatTrack}
            >
              Reset trace
            </button>
          </div>
        </section>
      ) : null}

      {activeTab === "course" ? (
        <section className="panel-card stack-gap">
          <div className="panel-card__heading">
            <p className="label">Météo</p>
            <h2>Conditions mer</h2>
          </div>
          <div className="environment-grid">
            <article>
              <span>Vent</span>
              <strong>{wind ? `${wind.speed.toFixed(1)} m/s` : "--"}</strong>
              <small>{wind ? `${Math.round(wind.direction)}°` : "non chargé"}</small>
            </article>
            <article>
              <span>Pression</span>
              <strong>{marine ? `${Math.round(marine.pressureHpa)} hPa` : "--"}</strong>
              <small>Atmosphère</small>
            </article>
            <article>
              <span>Houle</span>
              <strong>{marine ? `${marine.waveHeightMeters.toFixed(1)} m` : "--"}</strong>
              <small>{marine ? `${marine.wavePeriodSeconds.toFixed(1)} s` : "période"}</small>
            </article>
            <article>
              <span>Courant</span>
              <strong>{marine ? `${marine.currentSpeedKnots.toFixed(1)} nd` : "--"}</strong>
              <small>{marine ? `${Math.round(marine.currentDirection)}°` : "direction"}</small>
            </article>
          </div>
          <button
            type="button"
            className="ghost-button"
            onClick={() => {
              void postJson(`${apiBaseUrl}/api/weather/refresh`, {});
            }}
          >
            Rafraîchir météo
          </button>
        </section>
      ) : null}

      {activeTab === "course" ? (
        <section className="panel-card stack-gap">
          <div className="panel-card__heading">
            <p className="label">Position bateau</p>
            <h2>Télémétrie</h2>
          </div>
          <div className="coordinates-card">
            <p>Latitude: {boatState?.lat.toFixed(5) ?? "--"}</p>
            <p>Longitude: {boatState?.lon.toFixed(5) ?? "--"}</p>
          </div>
        </section>
      ) : null}
    </aside>
  );
}

export async function pushStartLine(apiBaseUrl: string, startLine: StartLine): Promise<void> {
  await postJson(`${apiBaseUrl}/api/config/start-line`, startLine);
}

export async function pushBoatPosition(apiBaseUrl: string, position: GeoPoint): Promise<void> {
  await postJson(`${apiBaseUrl}/api/simulation/position`, position);
}

export async function pushPrestartSetup(apiBaseUrl: string, minutes: number): Promise<void> {
  await postJson(`${apiBaseUrl}/api/simulation/prestart`, { minutes });
}

export async function pushImportedBuoysConfig(
  apiBaseUrl: string,
  payload: { regattaName: string; startLine: StartLine },
): Promise<void> {
  await postJson(`${apiBaseUrl}/api/config/import-buoys`, payload);
}
