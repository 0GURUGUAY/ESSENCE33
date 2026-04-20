import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import {
  MIN_COURSE_BUOYS,
  MIN_FINISH_BUOYS,
  destinationPoint,
  haversineDistance,
  type BoatState,
  type GeoPoint,
  type MarineField,
  type MarineState,
  type StartLine,
} from "@essence33/shared";

import type { PlacementMode } from "../store/useRaceStore";

type MapViewProps = {
  apiBaseUrl: string;
  boatState: BoatState | null;
  startLine: StartLine | null;
  targetPoint: GeoPoint | null;
  prestartTrace: GeoPoint[];
  optimalRoute: GeoPoint[];
  activeRouteTarget: GeoPoint | null;
  placementMode: PlacementMode;
  marine: MarineState;
  trackResetToken: number;
  onMapPointSelected: (point: GeoPoint) => void;
  onStartLineChanged: (startLine: StartLine) => void | Promise<void>;
};

type FieldVector = {
  point: GeoPoint;
  direction: number;
  positions: [number, number][];
  label: string;
};

const defaultCenter: [number, number] = [43.5804, 7.1292];

function marineFieldUrl(apiBaseUrl: string, bounds: { north: number; south: number; east: number; west: number }): string {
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

function placementLabel(placementMode: PlacementMode): string {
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

function MapClickHandler({ onMapPointSelected }: Pick<MapViewProps, "onMapPointSelected">) {
  useMapEvents({
    click(event) {
      onMapPointSelected({ lat: event.latlng.lat, lon: event.latlng.lng });
    },
  });

  return null;
}

function MarineFieldLoader({
  apiBaseUrl,
  onFieldLoaded,
}: {
  apiBaseUrl: string;
  onFieldLoaded: (field: MarineField | null) => void;
}) {
  const map = useMap();
  const requestIdRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let aborted = false;

    const loadField = async () => {
      const requestId = ++requestIdRef.current;
      const bounds = map.getBounds();

      try {
        const response = await fetch(
          marineFieldUrl(apiBaseUrl, {
            north: bounds.getNorth(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            west: bounds.getWest(),
          }),
        );

        if (!response.ok) {
          throw new Error("Unable to load marine field");
        }

        const field = (await response.json()) as MarineField;
        if (!aborted && requestId === requestIdRef.current) {
          onFieldLoaded(field);
        }
      } catch {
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

function RecenterMap({ boatState, followBoat }: Pick<MapViewProps, "boatState"> & { followBoat: boolean }) {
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

function vectorLine(origin: GeoPoint, direction: number, distanceMeters: number): [number, number][] {
  const end = destinationPoint(origin, direction, distanceMeters);
  return [
    [origin.lat, origin.lon],
    [end.lat, end.lon],
  ];
}

function vectorArrowIcon(direction: number, tone: "wind" | "current", value: string) {
  return L.divIcon({
    className: "vector-arrow-icon",
    html: `<div class="vector-arrow vector-arrow--${tone}" style="transform: rotate(${direction}deg);"><span class="vector-arrow__shaft"></span><span class="vector-arrow__head"></span></div><span class="vector-arrow__label">${value}</span>`,
    iconSize: [54, 28],
    iconAnchor: [27, 14],
  });
}

function buoyIcon(kind: "committee-a" | "committee-b" | "course" | "finish") {
  return L.divIcon({
    className: "buoy-icon-wrapper",
    html: `<div class="buoy-icon buoy-icon--${kind}"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export function MapView({ apiBaseUrl, boatState, startLine, targetPoint, prestartTrace, optimalRoute, activeRouteTarget, placementMode, marine, trackResetToken, onMapPointSelected, onStartLineChanged }: MapViewProps) {
  const [marineField, setMarineField] = useState<MarineField | null>(null);
  const [followBoat, setFollowBoat] = useState(false);
  const [boatTrack, setBoatTrack] = useState<Array<[number, number]>>([]);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const center = boatState ? ([boatState.lat, boatState.lon] as [number, number]) : defaultCenter;
  const boatIcon = useMemo(
    () =>
      L.divIcon({
        className: "boat-div-icon",
        html: `<div class="boat-marker" style="transform: rotate(${boatState?.heading ?? 0}deg);"></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    [boatState?.heading],
  );
  const committeeAIcon = useMemo(() => buoyIcon("committee-a"), []);
  const committeeBIcon = useMemo(() => buoyIcon("committee-b"), []);
  const courseIcon = useMemo(() => buoyIcon("course"), []);
  const finishIcon = useMemo(() => buoyIcon("finish"), []);

  const headingVector = boatState ? vectorLine(boatState, boatState.heading, 120) : null;
  const fieldWindVectors = useMemo<FieldVector[]>(
    () =>
      marineField?.samples.map((sample) => ({
        point: sample.point,
        direction: sample.windDirection,
        positions: vectorLine(sample.point, sample.windDirection, 180),
        label: `${sample.windSpeed.toFixed(1)} m/s`,
      })) ?? [],
    [marineField],
  );
  const fieldCurrentVectors = useMemo<FieldVector[]>(
    () =>
      marineField?.samples.map((sample) => ({
        point: sample.point,
        direction: sample.currentDirection,
        positions: vectorLine(sample.point, sample.currentDirection, 120),
        label: `${sample.currentSpeedKnots.toFixed(1)} nd`,
      })) ?? [],
    [marineField],
  );
  const courseRoute = useMemo(
    () =>
      startLine?.courseBuoys
        .filter((buoy): buoy is GeoPoint => buoy != null)
        .map((buoy) => [buoy.lat, buoy.lon] as [number, number]) ?? [],
    [startLine?.courseBuoys],
  );
  const finishLine = useMemo(
    () =>
      startLine?.finishBuoys
        .filter((buoy): buoy is GeoPoint => buoy != null)
        .map((buoy) => [buoy.lat, buoy.lon] as [number, number]) ?? [],
    [startLine?.finishBuoys],
  );
  const optimalRoutePositions = useMemo(
    () => optimalRoute.map((point) => [point.lat, point.lon] as [number, number]),
    [optimalRoute],
  );
  const prestartTracePositions = useMemo(
    () => prestartTrace.map((point) => [point.lat, point.lon] as [number, number]),
    [prestartTrace],
  );
  const courseZonePoints = useMemo<[number, number][]>(() => {
    const points: [number, number][] = [];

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

    const nextPoint: [number, number] = [boatState.lat, boatState.lon];

    setBoatTrack((currentTrack) => {
      const previous = currentTrack[currentTrack.length - 1];

      if (previous) {
        const previousPoint: GeoPoint = { lat: previous[0], lon: previous[1] };
        const currentPoint: GeoPoint = { lat: nextPoint[0], lon: nextPoint[1] };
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

  const handleMarkerDragEnd = async (kind: PlacementMode, point: GeoPoint) => {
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

    const nextStartLine: StartLine = {
      committeeBoatA: kind === "committeeBoatA" ? point : startLine?.committeeBoatA ?? null,
      committeeBoatB: kind === "committeeBoatB" ? point : startLine?.committeeBoatB ?? null,
      courseBuoys: nextCourseBuoys,
      finishBuoys: nextFinishBuoys,
    };

    await onStartLineChanged(nextStartLine);
  };

  return (
    <section className="map-shell">
      <div className="map-overlay map-overlay--top-left">
        <div className="map-tools-stack">
          <span className="map-overlay__pill">
            {placementMode
              ? `Cliquez pour placer ${placementLabel(placementMode)}`
              : "Glissez les bouées pour ajuster la ligne, le parcours et l'arrivee"}
          </span>
          <label className="follow-boat-toggle">
            <input
              type="checkbox"
              checked={followBoat}
              onChange={(event) => {
                setFollowBoat(event.target.checked);
              }}
            />
            <span>Suivre le bateau</span>
          </label>
          <button
            type="button"
            onClick={handleRecenterCourseZone}
            style={{
              alignSelf: "flex-start",
              padding: "0.4rem 0.75rem",
              borderRadius: "999px",
              border: "1px solid rgba(20, 35, 66, 0.25)",
              background: "rgba(255, 255, 255, 0.95)",
              color: "#1c2f53",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Recentrer zone de course
          </button>
        </div>
      </div>

      <div className="map-overlay map-overlay--top-right">
        <div className="conditions-overlay">
          <article>
            <span>Vent</span>
            <strong>{marine ? `${marine.windSpeed.toFixed(1)} m/s` : "--"}</strong>
            <small>{marine ? `${Math.round(marine.windDirection)}°` : "direction"}</small>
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
        <div className="layer-legend">
          <span><i className="legend-swatch legend-swatch--wind" />Vent</span>
          <span><i className="legend-swatch legend-swatch--current" />Courant</span>
        </div>
      </div>

      <MapContainer
        center={center}
        zoom={14}
        scrollWheelZoom
        className="map-canvas"
        ref={(map) => {
          setMapInstance(map);
        }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapClickHandler onMapPointSelected={onMapPointSelected} />
        <MarineFieldLoader apiBaseUrl={apiBaseUrl} onFieldLoaded={setMarineField} />
        <RecenterMap boatState={boatState} followBoat={followBoat} />

        {startLine?.committeeBoatA ? (
          <Marker
            position={[startLine.committeeBoatA.lat, startLine.committeeBoatA.lon]}
            icon={committeeAIcon}
            draggable
            eventHandlers={{
              dragend: (event) => {
                const target = event.target as L.Marker;
                const position = target.getLatLng();
                void handleMarkerDragEnd("committeeBoatA", { lat: position.lat, lon: position.lng });
              },
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={0.95} permanent>
              Comité A
            </Tooltip>
          </Marker>
        ) : null}

        {startLine?.committeeBoatB ? (
          <Marker
            position={[startLine.committeeBoatB.lat, startLine.committeeBoatB.lon]}
            icon={committeeBIcon}
            draggable
            eventHandlers={{
              dragend: (event) => {
                const target = event.target as L.Marker;
                const position = target.getLatLng();
                void handleMarkerDragEnd("committeeBoatB", { lat: position.lat, lon: position.lng });
              },
            }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={0.95} permanent>
              Comité B
            </Tooltip>
          </Marker>
        ) : null}

        {startLine?.courseBuoys.map((buoy, index) =>
          buoy ? (
            <Marker
              key={`course-buoy-${index}`}
              position={[buoy.lat, buoy.lon]}
              icon={courseIcon}
              draggable
              eventHandlers={{
                dragend: (event) => {
                  const target = event.target as L.Marker;
                  const position = target.getLatLng();
                  void handleMarkerDragEnd(`courseBuoy${index}` as PlacementMode, { lat: position.lat, lon: position.lng });
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -10]} opacity={0.95} permanent>
                Parcours {index + 1}
              </Tooltip>
            </Marker>
          ) : null,
        )}

        {startLine?.finishBuoys.map((buoy, index) =>
          buoy ? (
            <Marker
              key={`finish-buoy-${index}`}
              position={[buoy.lat, buoy.lon]}
              icon={finishIcon}
              draggable
              eventHandlers={{
                dragend: (event) => {
                  const target = event.target as L.Marker;
                  const position = target.getLatLng();
                  void handleMarkerDragEnd(`finishBuoy${index}` as PlacementMode, { lat: position.lat, lon: position.lng });
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -10]} opacity={0.95} permanent>
                Arrivée {index + 1}
              </Tooltip>
            </Marker>
          ) : null,
        )}

        {targetPoint ? (
          <CircleMarker center={[targetPoint.lat, targetPoint.lon]} radius={7} pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#ff5b2d", fillOpacity: 1 }} />
        ) : null}

        {startLine?.committeeBoatA && startLine?.committeeBoatB ? (
          <Polyline
            positions={[
              [startLine.committeeBoatA.lat, startLine.committeeBoatA.lon],
              [startLine.committeeBoatB.lat, startLine.committeeBoatB.lon],
            ]}
            pathOptions={{ color: "#001a72", weight: 5 }}
          />
        ) : null}

        {courseRoute.length >= 2 ? (
          <Polyline positions={courseRoute} pathOptions={{ color: "#9c5f00", weight: 3, dashArray: "6 8", opacity: 0.85 }} />
        ) : null}

        {finishLine.length >= 2 ? (
          <Polyline positions={finishLine} pathOptions={{ color: "#c4143a", weight: 4, dashArray: "7 6", opacity: 0.9 }} />
        ) : null}

        {optimalRoutePositions.length >= 2 ? (
          <Polyline positions={optimalRoutePositions} pathOptions={{ color: "#ef4444", weight: 3.5, dashArray: "6 6", opacity: 0.95 }} />
        ) : null}

        {prestartTracePositions.length >= 2 ? (
          <Polyline positions={prestartTracePositions} pathOptions={{ color: "#0f9d58", weight: 3, dashArray: "10 8", opacity: 0.9 }} />
        ) : null}

        {boatTrack.length >= 2 ? (
          <Polyline positions={boatTrack} pathOptions={{ color: "#ff7a30", weight: 2.5, opacity: 0.65 }} />
        ) : null}

        {boatState && targetPoint ? (
          <Polyline positions={[[boatState.lat, boatState.lon], [targetPoint.lat, targetPoint.lon]]} pathOptions={{ color: "#ff6b2d", weight: 3, dashArray: "10 6" }} />
        ) : null}

        {boatState && activeRouteTarget ? (
          <Polyline
            positions={[[boatState.lat, boatState.lon], [activeRouteTarget.lat, activeRouteTarget.lon]]}
            pathOptions={{ color: "#ef4444", weight: 2.5, dashArray: "5 5", opacity: 0.9 }}
          />
        ) : null}

        {activeRouteTarget ? (
          <CircleMarker
            center={[activeRouteTarget.lat, activeRouteTarget.lon]}
            radius={6}
            pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#ef4444", fillOpacity: 1 }}
          />
        ) : null}

        {boatState ? <Marker position={[boatState.lat, boatState.lon]} icon={boatIcon} interactive={false} /> : null}
        {headingVector ? <Polyline positions={headingVector} pathOptions={{ color: "#0d1833", weight: 3 }} /> : null}
        {fieldWindVectors.map((vector, index) => (
          <Polyline key={`wind-line-${index}`} positions={vector.positions} pathOptions={{ color: "#1e78d7", weight: 2, dashArray: "8 6", opacity: 0.55 }} />
        ))}
        {fieldWindVectors.map((vector, index) => (
          <Marker key={`wind-arrow-${index}`} position={[vector.point.lat, vector.point.lon]} icon={vectorArrowIcon(vector.direction, "wind", vector.label)} interactive={false} />
        ))}
        {fieldCurrentVectors.map((vector, index) => (
          <Polyline key={`current-line-${index}`} positions={vector.positions} pathOptions={{ color: "#18a56f", weight: 2, dashArray: "4 6", opacity: 0.5 }} />
        ))}
        {fieldCurrentVectors.map((vector, index) => (
          <Marker key={`current-arrow-${index}`} position={[vector.point.lat, vector.point.lon]} icon={vectorArrowIcon(vector.direction, "current", vector.label)} interactive={false} />
        ))}
      </MapContainer>
    </section>
  );
}
