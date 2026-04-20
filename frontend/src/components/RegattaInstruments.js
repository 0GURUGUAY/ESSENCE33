import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
function normalizeDegrees(value) {
    const normalized = value % 360;
    return normalized < 0 ? normalized + 360 : normalized;
}
function windSectorLabel(degrees) {
    const sectors = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const index = Math.round(normalizeDegrees(degrees) / 22.5) % sectors.length;
    return sectors[index];
}
function toKnots(speedMetersPerSecond) {
    return speedMetersPerSecond / 0.514444;
}
function smallestAngleDegrees(a, b) {
    const diff = Math.abs(normalizeDegrees(a) - normalizeDegrees(b));
    return diff > 180 ? 360 - diff : diff;
}
function clampPercent(value, min, max) {
    if (max <= min) {
        return 0;
    }
    const ratio = (value - min) / (max - min);
    return Math.max(0, Math.min(1, ratio)) * 100;
}
export function RegattaInstruments({ boatState, wind }) {
    const boatSpeed = boatState?.speed ?? 0;
    const boatSpeedPercent = clampPercent(boatSpeed, 0, 12);
    const windSpeedKnots = wind ? toKnots(wind.speed) : 0;
    const windSpeedPercent = clampPercent(windSpeedKnots, 0, 30);
    const windDirection = wind ? Math.round(normalizeDegrees(wind.direction)) : null;
    const boatHeading = boatState ? Math.round(normalizeDegrees(boatState.heading)) : null;
    const windBoatAngle = windDirection != null && boatHeading != null ? Math.round(smallestAngleDegrees(windDirection, boatHeading)) : null;
    return (_jsxs("section", { className: "panel-card stack-gap instrument-card", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "Mode r\u00E9gate" }), _jsx("h2", { children: "Instruments tactiques" })] }), _jsxs("div", { className: "instrument-grid", children: [_jsxs("article", { className: "instrument-gauge", children: [_jsx("p", { className: "instrument-gauge__title", children: "Vitesse bateau" }), _jsx("div", { className: "instrument-gauge__track", "aria-hidden": "true", children: _jsx("div", { className: "instrument-gauge__fill", style: { width: `${boatSpeedPercent}%` } }) }), _jsxs("div", { className: "instrument-gauge__values", children: [_jsxs("strong", { children: [boatSpeed.toFixed(1), " nd"] }), _jsx("small", { children: "0-12 nd" })] })] }), _jsxs("article", { className: "instrument-gauge", children: [_jsx("p", { className: "instrument-gauge__title", children: "Vent r\u00E9el" }), _jsx("div", { className: "instrument-gauge__track instrument-gauge__track--wind", "aria-hidden": "true", children: _jsx("div", { className: "instrument-gauge__fill instrument-gauge__fill--wind", style: { width: `${windSpeedPercent}%` } }) }), _jsxs("div", { className: "instrument-gauge__values", children: [_jsx("strong", { children: wind ? `${windSpeedKnots.toFixed(1)} nd` : "--" }), _jsx("small", { children: wind ? `${wind.speed.toFixed(1)} m/s` : "non chargé" })] })] })] }), _jsxs("div", { className: "wind-rose", "aria-label": "Direction du vent", children: [_jsxs("div", { className: "wind-rose__dial", children: [_jsx("div", { className: "wind-rose__speed-ring", style: {
                                    background: `conic-gradient(rgba(123, 228, 255, 0.95) 0deg ${(boatSpeedPercent * 3.6).toFixed(1)}deg, rgba(255, 255, 255, 0.12) ${(boatSpeedPercent * 3.6).toFixed(1)}deg 360deg)`,
                                } }), _jsx("div", { className: "wind-rose__ring" }), _jsx("div", { className: "wind-rose__axis wind-rose__axis--vertical" }), _jsx("div", { className: "wind-rose__axis wind-rose__axis--horizontal" }), _jsx("div", { className: "wind-rose__card wind-rose__card--n", children: "N" }), _jsx("div", { className: "wind-rose__card wind-rose__card--e", children: "E" }), _jsx("div", { className: "wind-rose__card wind-rose__card--s", children: "S" }), _jsx("div", { className: "wind-rose__card wind-rose__card--w", children: "W" }), _jsxs("div", { className: "wind-rose__arrow wind-rose__arrow--wind", style: { transform: `translate(-50%, -100%) rotate(${windDirection ?? 0}deg)` }, "aria-hidden": "true", children: [_jsx("span", { className: "wind-rose__arrow-shaft" }), _jsx("span", { className: "wind-rose__arrow-head" })] }), _jsxs("div", { className: "wind-rose__arrow wind-rose__arrow--boat", style: { transform: `translate(-50%, -100%) rotate(${boatHeading ?? 0}deg)` }, "aria-hidden": "true", children: [_jsx("span", { className: "wind-rose__arrow-shaft" }), _jsx("span", { className: "wind-rose__arrow-head" })] }), _jsxs("div", { className: "wind-rose__speed-chip", children: [boatSpeed.toFixed(1), " nd"] }), _jsx("div", { className: "wind-rose__center" })] }), _jsxs("div", { className: "wind-rose__legend", children: [_jsx("p", { children: "Direction vent" }), _jsx("strong", { children: windDirection != null ? `${windDirection}° ${windSectorLabel(windDirection)}` : "--" }), _jsx("p", { children: "Cap bateau" }), _jsx("strong", { children: boatHeading != null ? `${boatHeading}° ${windSectorLabel(boatHeading)}` : "--" }), _jsx("p", { children: "Angle vent / bateau" }), _jsx("strong", { children: windBoatAngle != null ? `${windBoatAngle}°` : "--" })] })] })] }));
}
