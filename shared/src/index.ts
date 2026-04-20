export type GeoPoint = {
  lat: number;
  lon: number;
};

export type BoatState = GeoPoint & {
  speed: number;
  heading: number;
};

export const MIN_COURSE_BUOYS = 3;
export const MIN_FINISH_BUOYS = 2;

export type StartLine = {
  committeeBoatA: GeoPoint | null;
  committeeBoatB: GeoPoint | null;
  courseBuoys: Array<GeoPoint | null>;
  finishBuoys: Array<GeoPoint | null>;
};

export type RaceState = {
  startTime: string;
  currentTime: string;
  regattaName: string;
};

export type SimulationState = {
  isRunning: boolean;
  speed: number;
  heading: number;
  autoPilotEnabled: boolean;
};

export type CourseLegPlan = {
  legNumber: number;
  targetLabel: string;
  headingDegrees: number;
  pointOfSail: string;
  estimatedSpeedKnots: number;
  distanceMeters: number;
  estimatedDurationSeconds: number;
};

export type CoursePlan = {
  generatedAt: string;
  windDirectionDegrees: number | null;
  minimumSailableAngleDegrees: number | null;
  routingMode: "upwind" | "downwind" | "direct";
  optimalBords: number;
  optimalRoute: GeoPoint[];
  activeRouteTarget: GeoPoint | null;
  activeLegNumber: number | null;
  remainingDistanceToNextTargetMeters: number | null;
  recommendedSailConfigIndex: number | null;
  recommendedSailConfigName: string | null;
  legs: CourseLegPlan[];
} | null;

export type WindState = {
  speed: number;
  direction: number;
  source: "openweathermap" | "open-meteo" | "simulated";
  updatedAt: string;
} | null;

export type MarineState = {
  windSpeed: number;
  windDirection: number;
  pressureHpa: number;
  waveHeightMeters: number;
  waveDirection: number;
  wavePeriodSeconds: number;
  currentSpeedKnots: number;
  currentDirection: number;
  source: "open-meteo" | "simulated";
  updatedAt: string;
} | null;

export type MarineVectorSample = {
  point: GeoPoint;
  windSpeed: number;
  windDirection: number;
  currentSpeedKnots: number;
  currentDirection: number;
  pressureHpa: number;
  waveHeightMeters: number;
};

export type MarineField = {
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  spacing: {
    rows: number;
    columns: number;
  };
  samples: MarineVectorSample[];
  source: "open-meteo";
  updatedAt: string;
};

export type TimingStatus = "green" | "orange" | "red" | "idle";

export type ApproachMetrics = {
  phase: "prestart" | "racing";
  targetPoint: GeoPoint | null;
  distanceToLineMeters: number | null;
  timeToLineSeconds: number | null;
  timeRemainingSeconds: number;
  deltaSeconds: number | null;
  status: TimingStatus;
  prestartMode?: "holding" | "run-up" | "attack" | null;
  prestartTrace?: GeoPoint[];
  recommendedCrossingSpeedKnots?: number | null;
};

// ---- POLAR DATA TYPES ----
export type PolarSlice = Record<number, number>; // twa (degrees) -> speed (knots)
export type PolarTable = Record<number, PolarSlice>; // tws (knots) -> PolarSlice

export type SailConfig = {
  name: string;
  polarTable: PolarTable;
};

export type BoatPolarData = {
  sailConfigs: SailConfig[];
  activeSailConfigIndex: number;
};

// Default Dufour 56 polar data
export const DEFAULT_DUFOUR_POLAR: PolarTable = {
  2: { 52: 1.2, 60: 1.5, 75: 1.7, 90: 1.8, 110: 1.6, 120: 1.5, 135: 1.3, 150: 1.1, 165: 0.9 },
  4: { 52: 2.8, 60: 3.5, 75: 4.0, 90: 4.2, 110: 3.9, 120: 3.7, 135: 3.2, 150: 2.8, 165: 2.3 },
  6: { 52: 6.1, 60: 6.8, 75: 7.4, 90: 7.6, 110: 7.3, 120: 7.1, 135: 6.4, 150: 5.8, 165: 5.2 },
  8: { 45: 6.3, 52: 7.1, 60: 7.8, 75: 8.6, 90: 8.9, 110: 8.5, 120: 8.3, 135: 7.6, 150: 6.9, 165: 6.2 },
  10: { 42: 6.9, 52: 8.0, 60: 8.8, 75: 9.7, 90: 10.1, 110: 9.6, 120: 9.4, 135: 8.7, 150: 7.8, 165: 7.0 },
  12: { 40: 7.3, 52: 8.7, 60: 9.6, 75: 10.5, 90: 10.9, 110: 10.3, 120: 10.0, 135: 9.3, 150: 8.4, 165: 7.5 },
  14: { 40: 7.7, 52: 9.2, 60: 10.2, 75: 11.2, 90: 11.6, 110: 10.9, 120: 10.5, 135: 9.8, 150: 8.9, 165: 8.0 },
  16: { 40: 8.0, 52: 9.6, 60: 10.7, 75: 11.8, 90: 12.2, 110: 11.4, 120: 11.0, 135: 10.2, 150: 9.2, 165: 8.2 },
  20: { 40: 8.3, 52: 10.1, 60: 11.3, 75: 12.4, 90: 12.9, 110: 12.0, 120: 11.6, 135: 10.7, 150: 9.6, 165: 8.5 },
  24: { 40: 8.5, 52: 10.4, 60: 11.7, 75: 12.9, 90: 13.5, 110: 12.5, 120: 12.0, 135: 11.0, 150: 9.9, 165: 8.7 },
  28: { 40: 8.6, 52: 10.6, 60: 11.9, 75: 13.1, 90: 13.8, 110: 12.7, 120: 12.2, 135: 11.1, 150: 10.0, 165: 8.8 },
  30: { 40: 8.7, 52: 10.7, 60: 12.0, 75: 13.2, 90: 13.9, 110: 12.8, 120: 12.3, 135: 11.2, 150: 10.1, 165: 8.9 },
};

// GV + Génois - better upwind performance
export const DUFOUR_GENOIS_POLAR: PolarTable = {
  2: { 52: 1.3, 60: 1.6, 75: 1.9, 90: 1.9, 110: 1.6, 120: 1.5, 135: 1.2, 150: 1.0, 165: 0.8 },
  4: { 52: 3.0, 60: 3.8, 75: 4.3, 90: 4.3, 110: 3.8, 120: 3.6, 135: 3.0, 150: 2.5, 165: 2.0 },
  6: { 52: 6.5, 60: 7.2, 75: 7.9, 90: 7.9, 110: 7.2, 120: 6.9, 135: 6.0, 150: 5.2, 165: 4.6 },
  8: { 45: 6.8, 52: 7.6, 60: 8.4, 75: 9.2, 90: 9.2, 110: 8.3, 120: 8.0, 135: 7.1, 150: 6.2, 165: 5.5 },
  10: { 42: 7.4, 52: 8.6, 60: 9.5, 75: 10.4, 90: 10.4, 110: 9.3, 120: 9.0, 135: 8.0, 150: 7.0, 165: 6.2 },
  12: { 40: 7.9, 52: 9.3, 60: 10.4, 75: 11.3, 90: 11.3, 110: 10.0, 120: 9.6, 135: 8.6, 150: 7.6, 165: 6.8 },
  14: { 40: 8.3, 52: 9.8, 60: 11.0, 75: 12.0, 90: 12.0, 110: 10.5, 120: 10.1, 135: 9.0, 150: 8.0, 165: 7.1 },
  16: { 40: 8.6, 52: 10.3, 60: 11.6, 75: 12.7, 90: 12.7, 110: 11.0, 120: 10.6, 135: 9.4, 150: 8.3, 165: 7.4 },
  20: { 40: 8.9, 52: 10.8, 60: 12.2, 75: 13.3, 90: 13.3, 110: 11.5, 120: 11.1, 135: 9.8, 150: 8.8, 165: 7.8 },
  24: { 40: 9.1, 52: 11.1, 60: 12.6, 75: 13.8, 90: 13.8, 110: 11.9, 120: 11.5, 135: 10.1, 150: 9.0, 165: 8.0 },
  28: { 40: 9.2, 52: 11.3, 60: 12.8, 75: 14.0, 90: 14.0, 110: 12.1, 120: 11.7, 135: 10.2, 150: 9.1, 165: 8.1 },
  30: { 40: 9.3, 52: 11.4, 60: 12.9, 75: 14.1, 90: 14.1, 110: 12.2, 120: 11.8, 135: 10.3, 150: 9.2, 165: 8.2 },
};

// GV + Génaker - optimized for downwind
export const DUFOUR_GENAKER_POLAR: PolarTable = {
  2: { 52: 0.9, 60: 1.1, 75: 1.3, 90: 1.8, 110: 2.2, 120: 2.5, 135: 2.4, 150: 2.2, 165: 2.0 },
  4: { 52: 2.0, 60: 2.5, 75: 3.0, 90: 4.2, 110: 5.2, 120: 5.8, 135: 5.5, 150: 5.0, 165: 4.6 },
  6: { 52: 4.5, 60: 5.2, 75: 6.0, 90: 7.6, 110: 8.8, 120: 9.5, 135: 9.0, 150: 8.2, 165: 7.4 },
  8: { 45: 4.8, 52: 5.5, 60: 6.3, 75: 8.6, 90: 10.2, 110: 11.0, 120: 10.5, 135: 9.6, 150: 8.7, 165: 7.8 },
  10: { 42: 5.2, 52: 6.0, 60: 7.0, 75: 9.7, 90: 11.5, 110: 12.3, 120: 11.8, 135: 10.8, 150: 9.8, 165: 8.9 },
  12: { 40: 5.5, 52: 6.5, 60: 7.6, 75: 10.5, 90: 12.6, 110: 13.5, 120: 12.9, 135: 11.8, 150: 10.8, 165: 9.8 },
  14: { 40: 5.8, 52: 6.9, 60: 8.1, 75: 11.2, 90: 13.6, 110: 14.6, 120: 14.0, 135: 12.8, 150: 11.7, 165: 10.7 },
  16: { 40: 6.0, 52: 7.2, 60: 8.5, 75: 11.8, 90: 14.5, 110: 15.5, 120: 14.9, 135: 13.6, 150: 12.5, 165: 11.4 },
  20: { 40: 6.3, 52: 7.6, 60: 9.0, 75: 12.4, 90: 15.2, 110: 16.3, 120: 15.6, 135: 14.2, 150: 13.0, 165: 11.9 },
  24: { 40: 6.4, 52: 7.8, 60: 9.3, 75: 12.9, 90: 15.8, 110: 16.9, 120: 16.2, 135: 14.7, 150: 13.5, 165: 12.4 },
  28: { 40: 6.5, 52: 7.9, 60: 9.4, 75: 13.1, 90: 16.0, 110: 17.1, 120: 16.4, 135: 14.9, 150: 13.7, 165: 12.6 },
  30: { 40: 6.6, 52: 8.0, 60: 9.5, 75: 13.3, 90: 16.2, 110: 17.3, 120: 16.6, 135: 15.1, 150: 13.9, 165: 12.8 },
};

export const DEFAULT_BOAT_POLAR_DATA: BoatPolarData = {
  sailConfigs: [
    { name: "Foc + Grand-voile", polarTable: DEFAULT_DUFOUR_POLAR },
    { name: "GV + Génois", polarTable: DUFOUR_GENOIS_POLAR },
    { name: "GV + Génaker", polarTable: DUFOUR_GENAKER_POLAR },
  ],
  activeSailConfigIndex: 0,
};

export type AppSnapshot = {
  boatState: BoatState;
  startLine: StartLine;
  raceState: RaceState;
  simulation: SimulationState;
  wind: WindState;
  marine: MarineState;
  metrics: ApproachMetrics;
  coursePlan: CoursePlan;
  boatPolarData: BoatPolarData;
};

const EARTH_RADIUS_METERS = 6371000;
const METERS_PER_NAUTICAL_MILE = 1852;

export function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

export function toDegrees(value: number): number {
  return (value * 180) / Math.PI;
}

export function knotsToMetersPerSecond(knots: number): number {
  return knots * 0.514444;
}

export function haversineDistance(a: GeoPoint, b: GeoPoint): number {
  const latDelta = toRadians(b.lat - a.lat);
  const lonDelta = toRadians(b.lon - a.lon);
  const latA = toRadians(a.lat);
  const latB = toRadians(b.lat);

  const sinLat = Math.sin(latDelta / 2);
  const sinLon = Math.sin(lonDelta / 2);
  const root = sinLat * sinLat + Math.cos(latA) * Math.cos(latB) * sinLon * sinLon;
  const arc = 2 * Math.atan2(Math.sqrt(root), Math.sqrt(1 - root));

  return EARTH_RADIUS_METERS * arc;
}

function localCoordinates(origin: GeoPoint, point: GeoPoint): { x: number; y: number } {
  const x = toRadians(point.lon - origin.lon) * EARTH_RADIUS_METERS * Math.cos(toRadians(origin.lat));
  const y = toRadians(point.lat - origin.lat) * EARTH_RADIUS_METERS;

  return { x, y };
}

function geoFromLocal(origin: GeoPoint, x: number, y: number): GeoPoint {
  const lat = origin.lat + toDegrees(y / EARTH_RADIUS_METERS);
  const lon = origin.lon + toDegrees(x / (EARTH_RADIUS_METERS * Math.cos(toRadians(origin.lat))));

  return { lat, lon };
}

export function normalizeStartLine(startLine?: Partial<StartLine> | null): StartLine {
  const courseBuoys = startLine?.courseBuoys ? [...startLine.courseBuoys] : [];
  const finishBuoys = startLine?.finishBuoys ? [...startLine.finishBuoys] : [];

  while (courseBuoys.length < MIN_COURSE_BUOYS) {
    courseBuoys.push(null);
  }

  while (finishBuoys.length < MIN_FINISH_BUOYS) {
    finishBuoys.push(null);
  }

  return {
    committeeBoatA: startLine?.committeeBoatA ?? null,
    committeeBoatB: startLine?.committeeBoatB ?? null,
    courseBuoys,
    finishBuoys,
  };
}

export function projectPointOnLine(point: GeoPoint, startLine: StartLine): GeoPoint | null {
  const { committeeBoatA, committeeBoatB } = startLine;
  if (!committeeBoatA || !committeeBoatB) {
    return null;
  }

  const a = { x: 0, y: 0 };
  const b = localCoordinates(committeeBoatA, committeeBoatB);
  const p = localCoordinates(committeeBoatA, point);
  const segmentLengthSquared = b.x * b.x + b.y * b.y;

  if (segmentLengthSquared === 0) {
    return committeeBoatA;
  }

  const ratio = Math.max(0, Math.min(1, (p.x * b.x + p.y * b.y) / segmentLengthSquared));

  return geoFromLocal(committeeBoatA, a.x + b.x * ratio, a.y + b.y * ratio);
}

export function distancePointToLine(point: GeoPoint, startLine: StartLine): number | null {
  const projected = projectPointOnLine(point, startLine);

  return projected ? haversineDistance(point, projected) : null;
}

export function computeTimeToLine(distanceMeters: number | null, speedKnots: number): number | null {
  if (distanceMeters == null || speedKnots <= 0) {
    return null;
  }

  return distanceMeters / knotsToMetersPerSecond(speedKnots);
}

export function computeDeltaTime(timeToLineSeconds: number | null, timeRemainingSeconds: number): number | null {
  if (timeToLineSeconds == null) {
    return null;
  }

  return timeRemainingSeconds - timeToLineSeconds;
}

export function computeTimingStatus(deltaSeconds: number | null): TimingStatus {
  if (deltaSeconds == null) {
    return "idle";
  }

  const absoluteDelta = Math.abs(deltaSeconds);

  if (absoluteDelta <= 5) {
    return "green";
  }

  if (absoluteDelta <= 15) {
    return "orange";
  }

  return "red";
}

export function computeApproachMetrics(args: {
  boatState: BoatState;
  startLine: StartLine;
  startTime: string;
  currentTime: string;
  nextWaypoint?: GeoPoint | null;
  prestartTargetPoint?: GeoPoint | null;
  prestartMode?: "holding" | "run-up" | "attack" | null;
  prestartTrace?: GeoPoint[];
  recommendedCrossingSpeedKnots?: number | null;
}): ApproachMetrics {
  const startMs = new Date(args.startTime).getTime();
  const currentMs = new Date(args.currentTime).getTime();
  const rawRemaining = (startMs - currentMs) / 1000;

  if (rawRemaining <= 0 && args.nextWaypoint != null) {
    const elapsedRaceSeconds = Math.max(0, (currentMs - startMs) / 1000);
    const distToWaypoint = haversineDistance(args.boatState, args.nextWaypoint);
    const timeToWaypoint = computeTimeToLine(distToWaypoint, args.boatState.speed);
    return {
      phase: "racing",
      targetPoint: args.nextWaypoint,
      distanceToLineMeters: distToWaypoint,
      timeToLineSeconds: timeToWaypoint,
      timeRemainingSeconds: elapsedRaceSeconds,
      deltaSeconds: null,
      status: "idle",
      prestartMode: null,
      prestartTrace: [],
      recommendedCrossingSpeedKnots: null,
    };
  }

  const timeRemainingSeconds = Math.max(0, rawRemaining);
  const targetPoint = args.prestartTargetPoint ?? projectPointOnLine(args.boatState, args.startLine);
  const distanceToLineMeters = distancePointToLine(args.boatState, args.startLine);
  const timeToLineSeconds = computeTimeToLine(distanceToLineMeters, args.boatState.speed);
  const deltaSeconds = computeDeltaTime(timeToLineSeconds, timeRemainingSeconds);

  return {
    phase: "prestart",
    targetPoint,
    distanceToLineMeters,
    timeToLineSeconds,
    timeRemainingSeconds,
    deltaSeconds,
    status: computeTimingStatus(deltaSeconds),
    prestartMode: args.prestartMode ?? null,
    prestartTrace: args.prestartTrace ?? [],
    recommendedCrossingSpeedKnots: args.recommendedCrossingSpeedKnots ?? null,
  };
}

export function destinationPoint(point: GeoPoint, headingDegrees: number, distanceMeters: number): GeoPoint {
  const angularDistance = distanceMeters / EARTH_RADIUS_METERS;
  const heading = toRadians(headingDegrees);
  const latitude = toRadians(point.lat);
  const longitude = toRadians(point.lon);

  const nextLatitude = Math.asin(
    Math.sin(latitude) * Math.cos(angularDistance) +
      Math.cos(latitude) * Math.sin(angularDistance) * Math.cos(heading),
  );
  const nextLongitude =
    longitude +
    Math.atan2(
      Math.sin(heading) * Math.sin(angularDistance) * Math.cos(latitude),
      Math.cos(angularDistance) - Math.sin(latitude) * Math.sin(nextLatitude),
    );

  return {
    lat: toDegrees(nextLatitude),
    lon: toDegrees(nextLongitude),
  };
}

export function metersToNauticalMiles(distanceMeters: number): number {
  return distanceMeters / METERS_PER_NAUTICAL_MILE;
}

// ---- POLAR LOOKUP ----
function lerp(x: number, x0: number, x1: number, y0: number, y1: number): number {
  if (x1 === x0) return y0;
  return y0 + ((x - x0) * (y1 - y0)) / (x1 - x0);
}

function getBoundingValues(value: number, keys: number[]): [number, number] {
  const sorted = [...keys].sort((a, b) => a - b);
  let lower = sorted[0];
  let upper = sorted[sorted.length - 1];

  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] <= value) lower = sorted[i];
    if (sorted[i] >= value) {
      upper = sorted[i];
      break;
    }
  }

  return [lower, upper];
}

export function polarLookup(tws: number, twa: number, polarTable: PolarTable): number {
  let adjustedTwa = twa;
  if (adjustedTwa > 180) {
    adjustedTwa = 360 - adjustedTwa;
  }

  const twsKeys = Object.keys(polarTable).map(Number);
  if (twsKeys.length === 0) return 0;

  const [twsLow, twsHigh] = getBoundingValues(tws, twsKeys);

  const angleKeysLow = Object.keys(polarTable[twsLow] || {}).map(Number);
  const angleKeysHigh = Object.keys(polarTable[twsHigh] || {}).map(Number);

  if (angleKeysLow.length === 0 || angleKeysHigh.length === 0) return 0;

  const [twaLowL, twaHighL] = getBoundingValues(adjustedTwa, angleKeysLow);
  const [twaLowH, twaHighH] = getBoundingValues(adjustedTwa, angleKeysHigh);

  const vLL = polarTable[twsLow]?.[twaLowL] ?? 0;
  const vLH = polarTable[twsLow]?.[twaHighL] ?? vLL;
  const vHL = polarTable[twsHigh]?.[twaLowH] ?? 0;
  const vHH = polarTable[twsHigh]?.[twaHighH] ?? vHL;

  const vLow = lerp(adjustedTwa, twaLowL, twaHighL, vLL, vLH);
  const vHigh = lerp(adjustedTwa, twaLowH, twaHighH, vHL, vHH);

  return lerp(tws, twsLow, twsHigh, vLow, vHigh);
}
