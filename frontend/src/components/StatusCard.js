import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
function formatSeconds(value) {
    if (value == null || !Number.isFinite(value)) {
        return "--";
    }
    return `${Math.round(value)} s`;
}
function formatDistance(value) {
    if (value == null || !Number.isFinite(value)) {
        return "--";
    }
    return `${Math.round(value)} m`;
}
function deltaLabel(deltaSeconds) {
    if (deltaSeconds == null) {
        return "Données insuffisantes";
    }
    if (Math.abs(deltaSeconds) <= 5) {
        return "Timing parfait";
    }
    return deltaSeconds > 0 ? `Trop tôt de ${Math.round(deltaSeconds)} s` : `En retard de ${Math.round(Math.abs(deltaSeconds))} s`;
}
function formatElapsed(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
}
function formatChronometer(seconds) {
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
function chronoToneClass(tone) {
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
function countdownToneClass(seconds) {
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
export function StatusCard({ connected, metrics, initialEtaToLineSeconds }) {
    const tone = metrics?.status ?? "idle";
    const isRacing = metrics?.phase === "racing";
    const prestartModeLabel = metrics?.phase === "prestart"
        ? metrics.prestartMode === "attack"
            ? "Attaque ligne / Bouée 1"
            : metrics.prestartMode === "run-up"
                ? "Lancement final"
                : metrics.prestartMode === "holding"
                    ? "Stationnement proche ligne"
                    : "Pré-départ"
        : null;
    return (_jsxs("section", { className: `status-card status-${tone}`, children: [_jsxs("div", { className: "status-card__header", children: [_jsx("span", { className: `connection-pill ${connected ? "is-online" : "is-offline"}`, children: connected ? "Temps réel actif" : "Connexion indisponible" }), _jsx("p", { className: "status-card__eyebrow", children: isRacing ? "Course en cours" : "Assistant départ" })] }), _jsxs("div", { className: "status-card__hero", children: [_jsx("h1", { children: isRacing ? "En course" : deltaLabel(metrics?.deltaSeconds ?? null) }), _jsx("p", { children: isRacing ? "Données relatives au prochain point de passage." : "Projection sur la ligne avec stationnement contrôlé et accélération finale au top départ." })] }), _jsxs("div", { className: "status-grid", children: [_jsxs("article", { children: [_jsx("span", { children: isRacing ? "Distance bouée" : "Distance ligne" }), _jsx("strong", { children: formatDistance(metrics?.distanceToLineMeters ?? null) })] }), _jsxs("article", { children: [_jsx("span", { children: isRacing ? "Temps vers bouée" : "Chrono vers ligne" }), _jsx("strong", { className: `status-chronometer ${chronoToneClass(tone)}`, children: formatChronometer(metrics?.timeToLineSeconds ?? null) })] }), _jsxs("article", { children: [_jsx("span", { children: isRacing ? "Temps de course" : "Chronomètre départ" }), _jsx("strong", { className: `status-chronometer status-countdown ${isRacing ? "status-countdown--idle" : countdownToneClass(metrics?.timeRemainingSeconds ?? null)}`, children: isRacing ? formatElapsed(metrics?.timeRemainingSeconds ?? 0) : formatChronometer(metrics?.timeRemainingSeconds ?? 0) })] }), !isRacing && (_jsxs(_Fragment, { children: [_jsxs("article", { children: [_jsx("span", { children: "Delta" }), _jsx("strong", { children: formatSeconds(metrics?.deltaSeconds ?? null) })] }), _jsxs("article", { children: [_jsx("span", { children: "ETA initiale ligne" }), _jsx("strong", { children: formatSeconds(initialEtaToLineSeconds) })] }), _jsxs("article", { children: [_jsx("span", { children: "Mode d\u00E9part" }), _jsx("strong", { children: prestartModeLabel ?? "--" })] }), _jsxs("article", { children: [_jsx("span", { children: "Vitesse passage vis\u00E9e" }), _jsx("strong", { children: metrics?.recommendedCrossingSpeedKnots != null ? `${metrics.recommendedCrossingSpeedKnots.toFixed(1)} nd` : "--" })] })] }))] })] }));
}
