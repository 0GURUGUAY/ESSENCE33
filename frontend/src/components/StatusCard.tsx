import type { ApproachMetrics } from "@essence33/shared";

type StatusCardProps = {
  connected: boolean;
  metrics: ApproachMetrics | null;
  initialEtaToLineSeconds: number | null;
};

function formatSeconds(value: number | null): string {
  if (value == null || !Number.isFinite(value)) {
    return "--";
  }

  return `${Math.round(value)} s`;
}

function formatDistance(value: number | null): string {
  if (value == null || !Number.isFinite(value)) {
    return "--";
  }

  return `${Math.round(value)} m`;
}

function deltaLabel(deltaSeconds: number | null): string {
  if (deltaSeconds == null) {
    return "Données insuffisantes";
  }

  if (Math.abs(deltaSeconds) <= 5) {
    return "Timing parfait";
  }

  return deltaSeconds > 0 ? `Trop tôt de ${Math.round(deltaSeconds)} s` : `En retard de ${Math.round(Math.abs(deltaSeconds))} s`;
}

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatChronometer(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) {
    return "--:--";
  }

  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainingSeconds = total % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function chronoToneClass(tone: "green" | "orange" | "red" | "idle"): string {
  switch (tone) {
    case "green":
      return "status-chronometer--green";
    case "orange":
      return "status-chronometer--orange";
    case "red":
      return "status-chronometer--red";
    default:
      return "status-chronometer--idle";
  }
}

function countdownToneClass(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds)) {
    return "status-countdown--idle";
  }

  if (seconds <= 60) {
    return "status-countdown--1m";
  }

  if (seconds <= 120) {
    return "status-countdown--2m";
  }

  if (seconds <= 180) {
    return "status-countdown--3m";
  }

  if (seconds <= 300) {
    return "status-countdown--5m";
  }

  return "status-countdown--idle";
}

export function StatusCard({ connected, metrics, initialEtaToLineSeconds }: StatusCardProps) {
  const tone = metrics?.status ?? "idle";
  const isRacing = metrics?.phase === "racing";
  const prestartModeLabel =
    metrics?.phase === "prestart"
      ? metrics.prestartMode === "attack"
        ? "Attaque ligne / Bouée 1"
        : metrics.prestartMode === "run-up"
        ? "Lancement final"
        : metrics.prestartMode === "holding"
          ? "Stationnement proche ligne"
          : "Pré-départ"
      : null;

  return (
    <section className={`status-card status-${tone}`}>
      <div className="status-card__header">
        <span className={`connection-pill ${connected ? "is-online" : "is-offline"}`}>
          {connected ? "Temps réel actif" : "Connexion indisponible"}
        </span>
        <p className="status-card__eyebrow">{isRacing ? "Course en cours" : "Assistant départ"}</p>
      </div>

      <div className="status-card__hero">
        <h1>{isRacing ? "En course" : deltaLabel(metrics?.deltaSeconds ?? null)}</h1>
        <p>{isRacing ? "Données relatives au prochain point de passage." : "Projection sur la ligne avec stationnement contrôlé et accélération finale au top départ."}</p>
      </div>

      <div className="status-grid">
        <article>
          <span>{isRacing ? "Distance bouée" : "Distance ligne"}</span>
          <strong>{formatDistance(metrics?.distanceToLineMeters ?? null)}</strong>
        </article>
        <article>
          <span>{isRacing ? "Temps vers bouée" : "Chrono vers ligne"}</span>
          <strong className={`status-chronometer ${chronoToneClass(tone)}`}>
            {formatChronometer(metrics?.timeToLineSeconds ?? null)}
          </strong>
        </article>
        <article>
          <span>{isRacing ? "Temps de course" : "Chronomètre départ"}</span>
          <strong className={`status-chronometer status-countdown ${isRacing ? "status-countdown--idle" : countdownToneClass(metrics?.timeRemainingSeconds ?? null)}`}>
            {isRacing ? formatElapsed(metrics?.timeRemainingSeconds ?? 0) : formatChronometer(metrics?.timeRemainingSeconds ?? 0)}
          </strong>
        </article>
        {!isRacing && (
          <>
            <article>
              <span>Delta</span>
              <strong>{formatSeconds(metrics?.deltaSeconds ?? null)}</strong>
            </article>
            <article>
              <span>ETA initiale ligne</span>
              <strong>{formatSeconds(initialEtaToLineSeconds)}</strong>
            </article>
            <article>
              <span>Mode départ</span>
              <strong>{prestartModeLabel ?? "--"}</strong>
            </article>
            <article>
              <span>Vitesse passage visée</span>
              <strong>{metrics?.recommendedCrossingSpeedKnots != null ? `${metrics.recommendedCrossingSpeedKnots.toFixed(1)} nd` : "--"}</strong>
            </article>
          </>
        )}
      </div>
    </section>
  );
}
