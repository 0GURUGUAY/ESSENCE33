import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { MIN_COURSE_BUOYS, MIN_FINISH_BUOYS, haversineDistance, normalizeStartLine, } from "@essence33/shared";
import { RegattaInstruments } from "./RegattaInstruments";
function formatPoint(point) {
    return point ? `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}` : "non défini";
}
function toLocalDateTimeValue(value) {
    const date = new Date(value);
    const timezoneOffset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
}
function formatDistance(value) {
    if (value == null || !Number.isFinite(value)) {
        return "--";
    }
    return `${Math.round(value)} m`;
}
function toPoint(input) {
    if (!input || typeof input !== "object") {
        return null;
    }
    const candidate = input;
    const latValue = typeof candidate.lat === "number" ? candidate.lat : candidate.latitude;
    const lonValue = typeof candidate.lon === "number" ? candidate.lon : candidate.lng ?? candidate.longitude;
    if (typeof latValue !== "number" || typeof lonValue !== "number") {
        return null;
    }
    return { lat: latValue, lon: lonValue };
}
function toPointArray(input, expectedLength) {
    const source = Array.isArray(input) ? input : [];
    const next = source.map((entry) => toPoint(entry));
    while (next.length < expectedLength) {
        next.push(null);
    }
    return next;
}
function parseImportedStartLine(data) {
    if (!data || typeof data !== "object") {
        return null;
    }
    const root = data;
    const source = root.startLine ?? root;
    return normalizeStartLine({
        committeeBoatA: toPoint(source.committeeBoatA),
        committeeBoatB: toPoint(source.committeeBoatB),
        courseBuoys: toPointArray(source.courseBuoys ?? source.course, MIN_COURSE_BUOYS),
        finishBuoys: toPointArray(source.finishBuoys ?? source.finish, MIN_FINISH_BUOYS),
    });
}
async function postJson(url, body) {
    await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
}
export function ControlPanel({ activeTab, onTabChange, apiBaseUrl, boatState, simulation, startLine, regattaName, marine, wind, onResetBoatTrack, onSelectPlacement, }) {
    const defaultStartTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const [prestartMinutes, setPrestartMinutes] = useState(5);
    const [importMessage, setImportMessage] = useState("Aucun fichier importe ou exporte");
    const [turboSpeed, setTurboSpeed] = useState(false);
    const [speedMultiplier, setSpeedMultiplier] = useState(1);
    const distanceToCommitteeA = boatState && startLine?.committeeBoatA ? haversineDistance(boatState, startLine.committeeBoatA) : null;
    const distanceToCommitteeB = boatState && startLine?.committeeBoatB ? haversineDistance(boatState, startLine.committeeBoatB) : null;
    const courseDistances = startLine?.courseBuoys.map((buoy) => (boatState && buoy ? haversineDistance(boatState, buoy) : null)) ?? [];
    const finishDistances = startLine?.finishBuoys.map((buoy) => (boatState && buoy ? haversineDistance(boatState, buoy) : null)) ?? [];
    const simulationRunning = simulation?.isRunning ?? false;
    const launchLabel = simulationRunning ? "Simulation en cours" : "Lancer la simulation";
    const buoyRows = [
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
    const handleImportFile = async (event) => {
        const file = event.target.files?.[0];
        if (!file) {
            return;
        }
        try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const parsedStartLine = parseImportedStartLine(parsed);
            if (!parsedStartLine) {
                setImportMessage("Import refuse: format JSON invalide");
                return;
            }
            const nextRegattaName = file.name.replace(/\.[^/.]+$/, "") || "Regate_Importee";
            await pushImportedBuoysConfig(apiBaseUrl, { regattaName: nextRegattaName, startLine: parsedStartLine });
            onResetBoatTrack();
            setImportMessage(`Import OK: ${nextRegattaName}`);
        }
        catch {
            setImportMessage("Import refuse: lecture ou JSON invalide");
        }
        finally {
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
    return (_jsxs("aside", { className: "panel stack-gap", children: [_jsxs("section", { className: "panel-card panel-tabs", children: [_jsx("button", { type: "button", className: `tab-button ${activeTab === "initialisation" ? "is-active" : ""}`, onClick: () => {
                            onTabChange("initialisation");
                        }, children: "Initialisation" }), _jsx("button", { type: "button", className: `tab-button ${activeTab === "course" ? "is-active" : ""}`, onClick: () => {
                            onTabChange("course");
                        }, children: "Course" }), _jsx("button", { type: "button", className: `tab-button ${activeTab === "polaire" ? "is-active" : ""}`, onClick: () => {
                            onTabChange("polaire");
                        }, children: "Polaire" })] }), activeTab === "course" ? _jsx(RegattaInstruments, { boatState: boatState, wind: wind }) : null, activeTab === "initialisation" ? (_jsxs("section", { className: "panel-card stack-gap", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "Ligne de d\u00E9part" }), _jsx("h2", { children: "Placement manuel" })] }), _jsxs("div", { className: "button-row", children: [_jsx("button", { type: "button", className: "ghost-button", onClick: () => onSelectPlacement("committeeBoatA"), children: "Comit\u00E9 A" }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => onSelectPlacement("committeeBoatB"), children: "Comit\u00E9 B" }), Array.from({ length: startLine?.courseBuoys.length ?? MIN_COURSE_BUOYS }, (_, index) => (_jsxs("button", { type: "button", className: "ghost-button", onClick: () => onSelectPlacement(`courseBuoy${index}`), children: ["Parcours ", index + 1] }, `course-place-${index}`))), _jsx("button", { type: "button", className: "ghost-button", onClick: () => onSelectPlacement("finishBuoy0"), children: "Arriv\u00E9e 1" }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => onSelectPlacement("finishBuoy1"), children: "Arriv\u00E9e 2" })] }), _jsxs("div", { className: "button-row", children: [_jsx("button", { type: "button", className: "ghost-button", onClick: () => void handleAddCourseBuoy(), children: "+ Bou\u00E9e parcours" }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => void handleRemoveCourseBuoy(), children: "- Bou\u00E9e parcours" })] }), _jsx("div", { className: "buoy-table-shell", children: _jsxs("table", { className: "buoy-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Bou\u00E9e" }), _jsx("th", { children: "Coordonn\u00E9es GPS" }), _jsx("th", { children: "Distance bateau" })] }) }), _jsx("tbody", { children: buoyRows.map((row) => (_jsxs("tr", { children: [_jsx("td", { children: row.label }), _jsx("td", { children: formatPoint(row.point) }), _jsx("td", { children: formatDistance(row.distance) })] }, row.label))) })] }) })] })) : null, activeTab === "initialisation" ? (_jsxs("section", { className: "panel-card stack-gap", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "Import r\u00E9gate" }), _jsx("h2", { children: "Bou\u00E9es JSON" })] }), _jsxs("label", { className: "field", children: [_jsx("span", { children: "Fichier JSON des bou\u00E9es" }), _jsx("input", { type: "file", accept: "application/json,.json", onChange: (event) => {
                                    void handleImportFile(event);
                                } })] }), _jsx("button", { type: "button", className: "ghost-button", onClick: handleExportBuoys, children: "Exporter les bou\u00E9es en JSON" }), _jsx("p", { className: "import-status", children: importMessage })] })) : null, activeTab === "initialisation" ? (_jsxs("section", { className: "panel-card stack-gap", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "D\u00E9part officiel" }), _jsx("h2", { children: "Compte \u00E0 rebours" })] }), _jsxs("label", { className: "field", children: [_jsx("span", { children: "Heure du d\u00E9part" }), _jsx("input", { type: "datetime-local", defaultValue: toLocalDateTimeValue(defaultStartTime), onChange: (event) => {
                                    const nextStartTime = new Date(event.target.value).toISOString();
                                    void postJson(`${apiBaseUrl}/api/config/race`, { startTime: nextStartTime });
                                } })] })] })) : null, activeTab === "course" ? (_jsxs("section", { className: "panel-card stack-gap", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "Simulation" }), _jsx("h2", { children: "R\u00E9glages du bateau" })] }), _jsxs("label", { className: "field field--inline-toggle", children: [_jsx("span", { children: "Mode parcours auto (Bou\u00E9e 1 - 2 - 3)" }), _jsx("input", { type: "checkbox", checked: simulation?.autoPilotEnabled ?? true, onChange: (event) => {
                                    void postJson(`${apiBaseUrl}/api/simulation/control`, { autoPilotEnabled: event.target.checked });
                                } })] }), _jsxs("label", { className: "field", children: [_jsx("span", { children: "Pr\u00E9-positionnement avant d\u00E9part" }), _jsxs("select", { value: prestartMinutes, onChange: (event) => {
                                    setPrestartMinutes(Number(event.target.value));
                                }, children: [_jsx("option", { value: 2, children: "2 minutes" }), _jsx("option", { value: 5, children: "5 minutes" }), _jsx("option", { value: 10, children: "10 minutes" })] }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => {
                                    void pushPrestartSetup(apiBaseUrl, prestartMinutes);
                                }, children: "Appliquer le pr\u00E9-d\u00E9part" })] }), _jsxs("label", { className: "field", children: [_jsx("span", { children: "Vitesse (nd)" }), _jsx("input", { type: "range", min: "0", max: "12", step: "0.1", value: Math.min(12, (simulation?.speed ?? boatState?.speed ?? 0) / speedMultiplier), onChange: (event) => {
                                    const base = Number(event.target.value);
                                    void postJson(`${apiBaseUrl}/api/simulation/control`, { speed: base * speedMultiplier });
                                } }), _jsxs("strong", { children: [(boatState?.speed ?? 0).toFixed(1), " nd"] }), _jsx("div", { style: { display: "flex", gap: "0.4rem", marginTop: "0.4rem" }, children: [1, 10, 20].map((mult) => (_jsx("button", { type: "button", className: speedMultiplier === mult ? "primary-button" : "ghost-button", style: { flex: 1, fontSize: "0.78rem", padding: "0.2rem 0.4rem" }, onClick: () => {
                                        setSpeedMultiplier(mult);
                                        const current = simulation?.speed ?? boatState?.speed ?? 0;
                                        const baseNormal = current / speedMultiplier;
                                        const clamped = Math.max(0, Math.min(12, baseNormal));
                                        void postJson(`${apiBaseUrl}/api/simulation/control`, { speed: clamped * mult });
                                    }, children: mult === 1 ? "× 1" : `× ${mult}` }, mult))) })] }), _jsxs("label", { className: "field", children: [_jsx("span", { children: "Cap (degr\u00E9s)" }), _jsx("input", { type: "range", min: "0", max: "359", step: "1", value: boatState?.heading ?? 0, onChange: (event) => {
                                    void postJson(`${apiBaseUrl}/api/simulation/control`, { heading: Number(event.target.value) });
                                } }), _jsxs("strong", { children: [Math.round(boatState?.heading ?? 0), "\u00B0"] })] }), _jsxs("div", { className: "button-row", children: [_jsx("button", { type: "button", className: "primary-button", disabled: simulationRunning, onClick: () => {
                                    void postJson(`${apiBaseUrl}/api/simulation/control`, { isRunning: true });
                                }, children: launchLabel }), _jsx("button", { type: "button", className: "ghost-button", disabled: !simulationRunning, onClick: () => {
                                    void postJson(`${apiBaseUrl}/api/simulation/control`, { isRunning: false });
                                }, children: "Pause" }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => {
                                    void postJson(`${apiBaseUrl}/api/simulation/stop`, {});
                                }, children: "Arr\u00EAt" }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => {
                                    void postJson(`${apiBaseUrl}/api/simulation/reset`, {});
                                }, children: "Reset simulation" }), _jsx("button", { type: "button", className: "ghost-button", onClick: onResetBoatTrack, children: "Reset trace" })] })] })) : null, activeTab === "course" ? (_jsxs("section", { className: "panel-card stack-gap", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "M\u00E9t\u00E9o" }), _jsx("h2", { children: "Conditions mer" })] }), _jsxs("div", { className: "environment-grid", children: [_jsxs("article", { children: [_jsx("span", { children: "Vent" }), _jsx("strong", { children: wind ? `${wind.speed.toFixed(1)} m/s` : "--" }), _jsx("small", { children: wind ? `${Math.round(wind.direction)}°` : "non chargé" })] }), _jsxs("article", { children: [_jsx("span", { children: "Pression" }), _jsx("strong", { children: marine ? `${Math.round(marine.pressureHpa)} hPa` : "--" }), _jsx("small", { children: "Atmosph\u00E8re" })] }), _jsxs("article", { children: [_jsx("span", { children: "Houle" }), _jsx("strong", { children: marine ? `${marine.waveHeightMeters.toFixed(1)} m` : "--" }), _jsx("small", { children: marine ? `${marine.wavePeriodSeconds.toFixed(1)} s` : "période" })] }), _jsxs("article", { children: [_jsx("span", { children: "Courant" }), _jsx("strong", { children: marine ? `${marine.currentSpeedKnots.toFixed(1)} nd` : "--" }), _jsx("small", { children: marine ? `${Math.round(marine.currentDirection)}°` : "direction" })] })] }), _jsx("button", { type: "button", className: "ghost-button", onClick: () => {
                            void postJson(`${apiBaseUrl}/api/weather/refresh`, {});
                        }, children: "Rafra\u00EEchir m\u00E9t\u00E9o" })] })) : null, activeTab === "course" ? (_jsxs("section", { className: "panel-card stack-gap", children: [_jsxs("div", { className: "panel-card__heading", children: [_jsx("p", { className: "label", children: "Position bateau" }), _jsx("h2", { children: "T\u00E9l\u00E9m\u00E9trie" })] }), _jsxs("div", { className: "coordinates-card", children: [_jsxs("p", { children: ["Latitude: ", boatState?.lat.toFixed(5) ?? "--"] }), _jsxs("p", { children: ["Longitude: ", boatState?.lon.toFixed(5) ?? "--"] })] })] })) : null] }));
}
export async function pushStartLine(apiBaseUrl, startLine) {
    await postJson(`${apiBaseUrl}/api/config/start-line`, startLine);
}
export async function pushBoatPosition(apiBaseUrl, position) {
    await postJson(`${apiBaseUrl}/api/simulation/position`, position);
}
export async function pushPrestartSetup(apiBaseUrl, minutes) {
    await postJson(`${apiBaseUrl}/api/simulation/prestart`, { minutes });
}
export async function pushImportedBuoysConfig(apiBaseUrl, payload) {
    await postJson(`${apiBaseUrl}/api/config/import-buoys`, payload);
}
