import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { MIN_COURSE_BUOYS, MIN_FINISH_BUOYS, destinationPoint, haversineDistance, } from "@essence33/shared";
const defaultCenter = [43.5804, 7.1292];
function marineFieldUrl(apiBaseUrl, bounds) {
    const query = new URLSearchParams({
        north: bounds.north.toString(),
        south: bounds.south.toString(),
        east: bounds.east.toString(),
        west: bounds.west.toString(),
        rows: "3",
        columns: "4",
    });
    return `${apiBaseUrl}/api/weather/field?${query.toString()}`;
}
function placementLabel(placementMode) {
    if (placementMode?.startsWith("courseBuoy")) {
        const index = Number(placementMode.replace("courseBuoy", ""));
        return `la bouée de parcours ${Number.isFinite(index) ? index + 1 : "?"}`;
    }
    if (placementMode?.startsWith("finishBuoy")) {
        const index = Number(placementMode.replace("finishBuoy", ""));
        return `la bouée d'arrivée ${Number.isFinite(index) ? index + 1 : "?"}`;
    }
    switch (placementMode) {
        case "committeeBoatA":
            return "le comité A";
        case "committeeBoatB":
            return "le comité B";
        default:
            return "la marque";
    }
}
function MapClickHandler({ onMapPointSelected }) {
    useMapEvents({
        click(event) {
            onMapPointSelected({ lat: event.latlng.lat, lon: event.latlng.lng });
        },
    });
    return null;
}
function MarineFieldLoader({ apiBaseUrl, onFieldLoaded, }) {
    const map = useMap();
    const requestIdRef = useRef(0);
    const timerRef = useRef(null);
    useEffect(() => {
        let aborted = false;
        const loadField = async () => {
            const requestId = ++requestIdRef.current;
            const bounds = map.getBounds();
            try {
                const response = await fetch(marineFieldUrl(apiBaseUrl, {
                    north: bounds.getNorth(),
                    south: bounds.getSouth(),
                    east: bounds.getEast(),
                    west: bounds.getWest(),
                }));
                if (!response.ok) {
                    throw new Error("Unable to load marine field");
                }
                const field = (await response.json());
                if (!aborted && requestId === requestIdRef.current) {
                    onFieldLoaded(field);
                }
            }
            catch {
                return;
            }
        };
        const scheduleLoad = () => {
            if (timerRef.current != null) {
                window.clearTimeout(timerRef.current);
            }
            timerRef.current = window.setTimeout(() => {
                void loadField();
            }, 250);
        };
        void loadField();
        map.on("moveend", scheduleLoad);
        map.on("zoomend", scheduleLoad);
        return () => {
            aborted = true;
            if (timerRef.current != null) {
                window.clearTimeout(timerRef.current);
            }
            map.off("moveend", scheduleLoad);
            map.off("zoomend", scheduleLoad);
        };
    }, [apiBaseUrl, map, onFieldLoaded]);
    return null;
}
function RecenterMap({ boatState, followBoat }) {
    const map = useMap();
    useEffect(() => {
        if (!boatState || !followBoat) {
            return;
        }
        const center = map.getCenter();
        const delta = Math.abs(center.lat - boatState.lat) + Math.abs(center.lng - boatState.lon);
        if (delta > 0.0025) {
            map.panTo([boatState.lat, boatState.lon], { animate: true, duration: 0.8 });
        }
    }, [boatState, map, followBoat]);
    return null;
}
function vectorLine(origin, direction, distanceMeters) {
    const end = destinationPoint(origin, direction, distanceMeters);
    return [
        [origin.lat, origin.lon],
        [end.lat, end.lon],
    ];
}
function vectorArrowIcon(direction, tone, value) {
    return L.divIcon({
        className: "vector-arrow-icon",
        html: `<div class="vector-arrow vector-arrow--${tone}" style="transform: rotate(${direction}deg);"><span class="vector-arrow__shaft"></span><span class="vector-arrow__head"></span></div><span class="vector-arrow__label">${value}</span>`,
        iconSize: [54, 28],
        iconAnchor: [27, 14],
    });
}
function buoyIcon(kind) {
    return L.divIcon({
        className: "buoy-icon-wrapper",
        html: `<div class="buoy-icon buoy-icon--${kind}"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
    });
}
export function MapView({ apiBaseUrl, boatState, startLine, targetPoint, prestartTrace, optimalRoute, activeRouteTarget, placementMode, marine, trackResetToken, onMapPointSelected, onStartLineChanged }) {
    const [marineField, setMarineField] = useState(null);
    const [followBoat, setFollowBoat] = useState(false);
    const [boatTrack, setBoatTrack] = useState([]);
    const [mapInstance, setMapInstance] = useState(null);
    const center = boatState ? [boatState.lat, boatState.lon] : defaultCenter;
    const boatIcon = useMemo(() => L.divIcon({
        className: "boat-div-icon",
        html: `<div class="boat-marker" style="transform: rotate(${boatState?.heading ?? 0}deg);"></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
    }), [boatState?.heading]);
    const committeeAIcon = useMemo(() => buoyIcon("committee-a"), []);
    const committeeBIcon = useMemo(() => buoyIcon("committee-b"), []);
    const courseIcon = useMemo(() => buoyIcon("course"), []);
    const finishIcon = useMemo(() => buoyIcon("finish"), []);
    const headingVector = boatState ? vectorLine(boatState, boatState.heading, 120) : null;
    const fieldWindVectors = useMemo(() => marineField?.samples.map((sample) => ({
        point: sample.point,
        direction: sample.windDirection,
        positions: vectorLine(sample.point, sample.windDirection, 180),
        label: `${sample.windSpeed.toFixed(1)} m/s`,
    })) ?? [], [marineField]);
    const fieldCurrentVectors = useMemo(() => marineField?.samples.map((sample) => ({
        point: sample.point,
        direction: sample.currentDirection,
        positions: vectorLine(sample.point, sample.currentDirection, 120),
        label: `${sample.currentSpeedKnots.toFixed(1)} nd`,
    })) ?? [], [marineField]);
    const courseRoute = useMemo(() => startLine?.courseBuoys
        .filter((buoy) => buoy != null)
        .map((buoy) => [buoy.lat, buoy.lon]) ?? [], [startLine?.courseBuoys]);
    const finishLine = useMemo(() => startLine?.finishBuoys
        .filter((buoy) => buoy != null)
        .map((buoy) => [buoy.lat, buoy.lon]) ?? [], [startLine?.finishBuoys]);
    const optimalRoutePositions = useMemo(() => optimalRoute.map((point) => [point.lat, point.lon]), [optimalRoute]);
    const prestartTracePositions = useMemo(() => prestartTrace.map((point) => [point.lat, point.lon]), [prestartTrace]);
    const courseZonePoints = useMemo(() => {
        const points = [];
        if (startLine?.committeeBoatA) {
            points.push([startLine.committeeBoatA.lat, startLine.committeeBoatA.lon]);
        }
        if (startLine?.committeeBoatB) {
            points.push([startLine.committeeBoatB.lat, startLine.committeeBoatB.lon]);
        }
        for (const buoy of startLine?.courseBuoys ?? []) {
            if (buoy) {
                points.push([buoy.lat, buoy.lon]);
            }
        }
        for (const buoy of startLine?.finishBuoys ?? []) {
            if (buoy) {
                points.push([buoy.lat, buoy.lon]);
            }
        }
        for (const point of optimalRoute) {
            points.push([point.lat, point.lon]);
        }
        for (const point of prestartTrace) {
            points.push([point.lat, point.lon]);
        }
        if (targetPoint) {
            points.push([targetPoint.lat, targetPoint.lon]);
        }
        if (activeRouteTarget) {
            points.push([activeRouteTarget.lat, activeRouteTarget.lon]);
        }
        return points;
    }, [activeRouteTarget, optimalRoute, prestartTrace, startLine?.committeeBoatA, startLine?.committeeBoatB, startLine?.courseBuoys, startLine?.finishBuoys, targetPoint]);
    const handleRecenterCourseZone = () => {
        if (!mapInstance || courseZonePoints.length === 0) {
            return;
        }
        if (courseZonePoints.length === 1) {
            mapInstance.setView(courseZonePoints[0], Math.max(mapInstance.getZoom(), 15), { animate: true });
            return;
        }
        mapInstance.fitBounds(courseZonePoints, {
            padding: [40, 40],
            animate: true,
        });
    };
    useEffect(() => {
        if (!boatState) {
            return;
        }
        const nextPoint = [boatState.lat, boatState.lon];
        setBoatTrack((currentTrack) => {
            const previous = currentTrack[currentTrack.length - 1];
            if (previous) {
                const previousPoint = { lat: previous[0], lon: previous[1] };
                const currentPoint = { lat: nextPoint[0], lon: nextPoint[1] };
                const deltaMeters = haversineDistance(previousPoint, currentPoint);
                if (deltaMeters < 5) {
                    return currentTrack;
                }
            }
            const nextTrack = [...currentTrack, nextPoint];
            return nextTrack;
        });
    }, [boatState]);
    useEffect(() => {
        setBoatTrack([]);
    }, [trackResetToken]);
    const handleMarkerDragEnd = async (kind, point) => {
        const nextCourseBuoys = [...(startLine?.courseBuoys ?? Array.from({ length: MIN_COURSE_BUOYS }, () => null))];
        const nextFinishBuoys = [...(startLine?.finishBuoys ?? Array.from({ length: MIN_FINISH_BUOYS }, () => null))];
        if (kind?.startsWith("courseBuoy")) {
            const buoyIndex = Number(kind.replace("courseBuoy", ""));
            if (Number.isFinite(buoyIndex) && buoyIndex >= 0) {
                while (nextCourseBuoys.length <= buoyIndex) {
                    nextCourseBuoys.push(null);
                }
                nextCourseBuoys[buoyIndex] = point;
            }
        }
        if (kind?.startsWith("finishBuoy")) {
            const buoyIndex = Number(kind.replace("finishBuoy", ""));
            if (Number.isFinite(buoyIndex) && buoyIndex >= 0 && buoyIndex < nextFinishBuoys.length) {
                nextFinishBuoys[buoyIndex] = point;
            }
        }
        const nextStartLine = {
            committeeBoatA: kind === "committeeBoatA" ? point : startLine?.committeeBoatA ?? null,
            committeeBoatB: kind === "committeeBoatB" ? point : startLine?.committeeBoatB ?? null,
            courseBuoys: nextCourseBuoys,
            finishBuoys: nextFinishBuoys,
        };
        await onStartLineChanged(nextStartLine);
    };
    return (_jsxs("section", { className: "map-shell", children: [_jsx("div", { className: "map-overlay map-overlay--top-left", children: _jsxs("div", { className: "map-tools-stack", children: [_jsx("span", { className: "map-overlay__pill", children: placementMode
                                ? `Cliquez pour placer ${placementLabel(placementMode)}`
                                : "Glissez les bouées pour ajuster la ligne, le parcours et l'arrivee" }), _jsxs("label", { className: "follow-boat-toggle", children: [_jsx("input", { type: "checkbox", checked: followBoat, onChange: (event) => {
                                        setFollowBoat(event.target.checked);
                                    } }), _jsx("span", { children: "Suivre le bateau" })] }), _jsx("button", { type: "button", onClick: handleRecenterCourseZone, style: {
                                alignSelf: "flex-start",
                                padding: "0.4rem 0.75rem",
                                borderRadius: "999px",
                                border: "1px solid rgba(20, 35, 66, 0.25)",
                                background: "rgba(255, 255, 255, 0.95)",
                                color: "#1c2f53",
                                fontWeight: 600,
                                cursor: "pointer",
                            }, children: "Recentrer zone de course" })] }) }), _jsxs("div", { className: "map-overlay map-overlay--top-right", children: [_jsxs("div", { className: "conditions-overlay", children: [_jsxs("article", { children: [_jsx("span", { children: "Vent" }), _jsx("strong", { children: marine ? `${marine.windSpeed.toFixed(1)} m/s` : "--" }), _jsx("small", { children: marine ? `${Math.round(marine.windDirection)}°` : "direction" })] }), _jsxs("article", { children: [_jsx("span", { children: "Pression" }), _jsx("strong", { children: marine ? `${Math.round(marine.pressureHpa)} hPa` : "--" }), _jsx("small", { children: "Atmosph\u00E8re" })] }), _jsxs("article", { children: [_jsx("span", { children: "Houle" }), _jsx("strong", { children: marine ? `${marine.waveHeightMeters.toFixed(1)} m` : "--" }), _jsx("small", { children: marine ? `${marine.wavePeriodSeconds.toFixed(1)} s` : "période" })] }), _jsxs("article", { children: [_jsx("span", { children: "Courant" }), _jsx("strong", { children: marine ? `${marine.currentSpeedKnots.toFixed(1)} nd` : "--" }), _jsx("small", { children: marine ? `${Math.round(marine.currentDirection)}°` : "direction" })] })] }), _jsxs("div", { className: "layer-legend", children: [_jsxs("span", { children: [_jsx("i", { className: "legend-swatch legend-swatch--wind" }), "Vent"] }), _jsxs("span", { children: [_jsx("i", { className: "legend-swatch legend-swatch--current" }), "Courant"] })] })] }), _jsxs(MapContainer, { center: center, zoom: 14, scrollWheelZoom: true, className: "map-canvas", ref: (map) => {
                    setMapInstance(map);
                }, children: [_jsx(TileLayer, { attribution: '\u00A9 <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" }), _jsx(MapClickHandler, { onMapPointSelected: onMapPointSelected }), _jsx(MarineFieldLoader, { apiBaseUrl: apiBaseUrl, onFieldLoaded: setMarineField }), _jsx(RecenterMap, { boatState: boatState, followBoat: followBoat }), startLine?.committeeBoatA ? (_jsx(Marker, { position: [startLine.committeeBoatA.lat, startLine.committeeBoatA.lon], icon: committeeAIcon, draggable: true, eventHandlers: {
                            dragend: (event) => {
                                const target = event.target;
                                const position = target.getLatLng();
                                void handleMarkerDragEnd("committeeBoatA", { lat: position.lat, lon: position.lng });
                            },
                        }, children: _jsx(Tooltip, { direction: "top", offset: [0, -10], opacity: 0.95, permanent: true, children: "Comit\u00E9 A" }) })) : null, startLine?.committeeBoatB ? (_jsx(Marker, { position: [startLine.committeeBoatB.lat, startLine.committeeBoatB.lon], icon: committeeBIcon, draggable: true, eventHandlers: {
                            dragend: (event) => {
                                const target = event.target;
                                const position = target.getLatLng();
                                void handleMarkerDragEnd("committeeBoatB", { lat: position.lat, lon: position.lng });
                            },
                        }, children: _jsx(Tooltip, { direction: "top", offset: [0, -10], opacity: 0.95, permanent: true, children: "Comit\u00E9 B" }) })) : null, startLine?.courseBuoys.map((buoy, index) => buoy ? (_jsx(Marker, { position: [buoy.lat, buoy.lon], icon: courseIcon, draggable: true, eventHandlers: {
                            dragend: (event) => {
                                const target = event.target;
                                const position = target.getLatLng();
                                void handleMarkerDragEnd(`courseBuoy${index}`, { lat: position.lat, lon: position.lng });
                            },
                        }, children: _jsxs(Tooltip, { direction: "top", offset: [0, -10], opacity: 0.95, permanent: true, children: ["Parcours ", index + 1] }) }, `course-buoy-${index}`)) : null), startLine?.finishBuoys.map((buoy, index) => buoy ? (_jsx(Marker, { position: [buoy.lat, buoy.lon], icon: finishIcon, draggable: true, eventHandlers: {
                            dragend: (event) => {
                                const target = event.target;
                                const position = target.getLatLng();
                                void handleMarkerDragEnd(`finishBuoy${index}`, { lat: position.lat, lon: position.lng });
                            },
                        }, children: _jsxs(Tooltip, { direction: "top", offset: [0, -10], opacity: 0.95, permanent: true, children: ["Arriv\u00E9e ", index + 1] }) }, `finish-buoy-${index}`)) : null), targetPoint ? (_jsx(CircleMarker, { center: [targetPoint.lat, targetPoint.lon], radius: 7, pathOptions: { color: "#ffffff", weight: 2, fillColor: "#ff5b2d", fillOpacity: 1 } })) : null, startLine?.committeeBoatA && startLine?.committeeBoatB ? (_jsx(Polyline, { positions: [
                            [startLine.committeeBoatA.lat, startLine.committeeBoatA.lon],
                            [startLine.committeeBoatB.lat, startLine.committeeBoatB.lon],
                        ], pathOptions: { color: "#001a72", weight: 5 } })) : null, courseRoute.length >= 2 ? (_jsx(Polyline, { positions: courseRoute, pathOptions: { color: "#9c5f00", weight: 3, dashArray: "6 8", opacity: 0.85 } })) : null, finishLine.length >= 2 ? (_jsx(Polyline, { positions: finishLine, pathOptions: { color: "#c4143a", weight: 4, dashArray: "7 6", opacity: 0.9 } })) : null, optimalRoutePositions.length >= 2 ? (_jsx(Polyline, { positions: optimalRoutePositions, pathOptions: { color: "#ef4444", weight: 3.5, dashArray: "6 6", opacity: 0.95 } })) : null, prestartTracePositions.length >= 2 ? (_jsx(Polyline, { positions: prestartTracePositions, pathOptions: { color: "#0f9d58", weight: 3, dashArray: "10 8", opacity: 0.9 } })) : null, boatTrack.length >= 2 ? (_jsx(Polyline, { positions: boatTrack, pathOptions: { color: "#ff7a30", weight: 2.5, opacity: 0.65 } })) : null, boatState && targetPoint ? (_jsx(Polyline, { positions: [[boatState.lat, boatState.lon], [targetPoint.lat, targetPoint.lon]], pathOptions: { color: "#ff6b2d", weight: 3, dashArray: "10 6" } })) : null, boatState && activeRouteTarget ? (_jsx(Polyline, { positions: [[boatState.lat, boatState.lon], [activeRouteTarget.lat, activeRouteTarget.lon]], pathOptions: { color: "#ef4444", weight: 2.5, dashArray: "5 5", opacity: 0.9 } })) : null, activeRouteTarget ? (_jsx(CircleMarker, { center: [activeRouteTarget.lat, activeRouteTarget.lon], radius: 6, pathOptions: { color: "#ffffff", weight: 2, fillColor: "#ef4444", fillOpacity: 1 } })) : null, boatState ? _jsx(Marker, { position: [boatState.lat, boatState.lon], icon: boatIcon, interactive: false }) : null, headingVector ? _jsx(Polyline, { positions: headingVector, pathOptions: { color: "#0d1833", weight: 3 } }) : null, fieldWindVectors.map((vector, index) => (_jsx(Polyline, { positions: vector.positions, pathOptions: { color: "#1e78d7", weight: 2, dashArray: "8 6", opacity: 0.55 } }, `wind-line-${index}`))), fieldWindVectors.map((vector, index) => (_jsx(Marker, { position: [vector.point.lat, vector.point.lon], icon: vectorArrowIcon(vector.direction, "wind", vector.label), interactive: false }, `wind-arrow-${index}`))), fieldCurrentVectors.map((vector, index) => (_jsx(Polyline, { positions: vector.positions, pathOptions: { color: "#18a56f", weight: 2, dashArray: "4 6", opacity: 0.5 } }, `current-line-${index}`))), fieldCurrentVectors.map((vector, index) => (_jsx(Marker, { position: [vector.point.lat, vector.point.lon], icon: vectorArrowIcon(vector.direction, "current", vector.label), interactive: false }, `current-arrow-${index}`)))] })] }));
}
