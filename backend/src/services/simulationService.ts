import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  computeApproachMetrics,
  DEFAULT_BOAT_POLAR_DATA,
  distancePointToLine,
  destinationPoint,
  haversineDistance,
  knotsToMetersPerSecond,
  normalizeStartLine,
  polarLookup,
  projectPointOnLine,
  type AppSnapshot,
  type BoatPolarData,
  type BoatState,
  type CoursePlan,
  type GeoPoint,
  type MarineState,
  type SimulationState,
  type StartLine,
  type WindState,
} from "@essence33/shared";

import { fetchMarineConditions } from "./marineWeather.js";

const CONFIG_DIR = resolve("./data");
const CONFIG_FILE = resolve(CONFIG_DIR, "regatta-config.json");

type PersistedConfig = {
  regattaName: string;
  startLine: StartLine;
  boatPolarData?: BoatPolarData;
};

function loadPersistedConfig(): PersistedConfig | null {
  try {
    if (!existsSync(CONFIG_FILE)) {
      return null;
    }

    const raw = readFileSync(CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw) as PersistedConfig;

    if (!parsed.startLine || !parsed.regattaName) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function savePersistedConfig(config: PersistedConfig): void {
  try {
    if (!existsSync(CONFIG_DIR)) {
      mkdirSync(CONFIG_DIR, { recursive: true });
    }

    writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf8");
  } catch {
    // non-bloquant
  }
}

const DEFAULT_SIMULATION_SPEED = 5.8;
const DEFAULT_SIMULATION_HEADING = 25;
const DEFAULT_TIME_TO_START_SECONDS = 5 * 60;
const ARRIVAL_RADIUS_METERS = 50;
const DEFAULT_NO_GO_ANGLE_DEGREES = 35;
const AUTO_TACK_SWITCH_TICKS = 24;
const AUTO_STAGNATION_SWITCH_TICKS = 10;
const UPWIND_THRESHOLD_DEGREES = 50;
const DOWNWIND_THRESHOLD_DEGREES = 165;
const MAX_PRESTART_DISTANCE_METERS = 1200;
const GATE_TOLERANCE_METERS = 40;
const BUOY_ROUNDING_RADIUS_METERS = 75;
const BUOY_ROUNDING_TRIGGER_METERS = 220;
const PRESTART_MIN_HOLD_DISTANCE_METERS = 80;
const PRESTART_MAX_HOLD_DISTANCE_METERS = 220;
const PRESTART_BASE_SEPARATION_METERS = 65;
const PRESTART_HOLD_PATTERN_BASE_METERS = 70;
const PRESTART_HOLD_PATTERN_MAX_METERS = 140;
const PRESTART_RUNUP_SECONDS = 18;
const PRESTART_FINAL_SETUP_SECONDS = 60;
const PRESTART_ATTACK_SECONDS = 30;
const PRESTART_NO_CROSS_BUFFER_METERS = 12;
const PRESTART_DRIFT_LOOKAHEAD_SECONDS = 35;
const PRESTART_WIND_DRIFT_FACTOR = 0.05;
const PRESTART_HOLD_SWITCH_DISTANCE_METERS = 22;

type PrestartApproachPlan = {
  holdingCenter: GeoPoint;
  holdingPortPoint: GeoPoint;
  holdingStarboardPoint: GeoPoint;
  runUpPoint: GeoPoint;
  crossingPoint: GeoPoint;
  attackTarget: GeoPoint;
  currentTarget: GeoPoint;
  mode: "holding" | "run-up" | "attack";
  recommendedCrossingSpeedKnots: number;
  prestartNormal: number;
  path: GeoPoint[];
};

function getStartLineCrossingPoint(startLine: StartLine): GeoPoint | null {
  if (!startLine.committeeBoatA || !startLine.committeeBoatB) {
    return null;
  }

  const lineMidpoint = {
    lat: (startLine.committeeBoatA.lat + startLine.committeeBoatB.lat) / 2,
    lon: (startLine.committeeBoatA.lon + startLine.committeeBoatB.lon) / 2,
  };
  const firstCourseBuoy = startLine.courseBuoys.find((buoy): buoy is GeoPoint => buoy != null) ?? null;

  return firstCourseBuoy ? projectPointOnLine(firstCourseBuoy, startLine) ?? lineMidpoint : lineMidpoint;
}

const DEFAULT_START_LINE: StartLine = {
  committeeBoatA: { lat: 43.5826, lon: 7.1277 },
  committeeBoatB: { lat: 43.5822, lon: 7.1312 },
  courseBuoys: [
    { lat: 43.5841, lon: 7.1342 },
    { lat: 43.5862, lon: 7.1388 },
    { lat: 43.5791, lon: 7.1411 },
  ],
  finishBuoys: [
    { lat: 43.5816, lon: 7.1268 },
    { lat: 43.5813, lon: 7.1296 },
  ],
};

function computeInitialBoatPosition(startLine: StartLine, speedKnots: number): GeoPoint {
  if (!startLine.committeeBoatA || !startLine.committeeBoatB) {
    return { lat: 43.5804, lon: 7.1292 };
  }

  const midpoint = {
    lat: (startLine.committeeBoatA.lat + startLine.committeeBoatB.lat) / 2,
    lon: (startLine.committeeBoatA.lon + startLine.committeeBoatB.lon) / 2,
  };
  const deltaLat = startLine.committeeBoatB.lat - startLine.committeeBoatA.lat;
  const deltaLon = startLine.committeeBoatB.lon - startLine.committeeBoatA.lon;
  const lineBearingDegrees = (Math.atan2(deltaLon, deltaLat) * 180) / Math.PI;
  const southSideNormal = computePrestartNormal(startLine, lineBearingDegrees, midpoint);
  const distanceMeters = knotsToMetersPerSecond(speedKnots) * DEFAULT_TIME_TO_START_SECONDS;

  return destinationPoint(midpoint, southSideNormal, distanceMeters);
}

function normalizeHeadingDegrees(heading: number): number {
  const normalized = heading % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

function computeBearingDegrees(from: GeoPoint, to: GeoPoint): number {
  const deltaLat = to.lat - from.lat;
  const deltaLon = to.lon - from.lon;
  return normalizeHeadingDegrees((Math.atan2(deltaLon, deltaLat) * 180) / Math.PI);
}

function smallestAngleDegrees(a: number, b: number): number {
  const diff = Math.abs(normalizeHeadingDegrees(a) - normalizeHeadingDegrees(b));
  return diff > 180 ? 360 - diff : diff;
}

function classifyPointOfSail(angleToWind: number): string {
  if (angleToWind < 40) {
    return "Près serré";
  }

  if (angleToWind < 70) {
    return "Près";
  }

  if (angleToWind < 100) {
    return "Travers";
  }

  if (angleToWind < 140) {
    return "Largue";
  }

  if (angleToWind < 165) {
    return "Grand largue";
  }

  return "Vent arrière";
}

function speedFactorFromAngle(angleToWind: number): number {
  if (angleToWind < 35) {
    return 0.45;
  }

  if (angleToWind < 50) {
    return 0.62;
  }

  if (angleToWind < 80) {
    return 0.82;
  }

  if (angleToWind < 110) {
    return 0.95;
  }

  if (angleToWind < 145) {
    return 0.88;
  }

  if (angleToWind < 170) {
    return 0.77;
  }

  return 0.68;
}

function getMinimumSailableAngleDegrees(polarData: BoatPolarData, windSpeedKnots: number | null): number {
  const activeConfig = polarData.sailConfigs[polarData.activeSailConfigIndex];
  if (!activeConfig) {
    return DEFAULT_NO_GO_ANGLE_DEGREES;
  }

  const twsValues = Object.keys(activeConfig.polarTable)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);

  if (twsValues.length === 0) {
    return DEFAULT_NO_GO_ANGLE_DEGREES;
  }

  const targetTws = windSpeedKnots != null && Number.isFinite(windSpeedKnots)
    ? twsValues.reduce((closest, current) =>
        Math.abs(current - windSpeedKnots) < Math.abs(closest - windSpeedKnots) ? current : closest,
      twsValues[0])
    : twsValues[0];

  const polarSlice = activeConfig.polarTable[targetTws] ?? {};
  const minAngle = Object.keys(polarSlice)
    .map((value) => Number(value))
    .filter((angle) => Number.isFinite(angle) && angle > 0)
    .sort((a, b) => a - b)[0];

  return minAngle ?? DEFAULT_NO_GO_ANGLE_DEGREES;
}

function isNoGo(desiredHeading: number, windDirection: number, minimumSailableAngleDegrees: number): boolean {
  return smallestAngleDegrees(desiredHeading, windDirection) < minimumSailableAngleDegrees;
}

function computeSailableHeading(
  desiredHeading: number,
  windDirection: number,
  tackSide: 1 | -1,
  minimumSailableAngleDegrees: number,
): number {
  if (!isNoGo(desiredHeading, windDirection, minimumSailableAngleDegrees)) {
    return normalizeHeadingDegrees(desiredHeading);
  }

  return normalizeHeadingDegrees(windDirection + tackSide * minimumSailableAngleDegrees);
}

function chooseBestFixedAngleHeading(
  desiredHeading: number,
  windDirection: number,
  targetAngleDegrees: number,
): { heading: number; tackSide: 1 | -1 } {
  const starboardHeading = normalizeHeadingDegrees(windDirection + targetAngleDegrees);
  const portHeading = normalizeHeadingDegrees(windDirection - targetAngleDegrees);
  const starboardDelta = smallestAngleDegrees(desiredHeading, starboardHeading);
  const portDelta = smallestAngleDegrees(desiredHeading, portHeading);

  if (starboardDelta <= portDelta) {
    return { heading: starboardHeading, tackSide: 1 };
  }

  return { heading: portHeading, tackSide: -1 };
}

function estimateBoatSpeedKnots(baseSpeed: number, heading: number, windDirection: number | null): number {
  if (windDirection == null) {
    return baseSpeed;
  }

  const twa = smallestAngleDegrees(heading, windDirection);
  const estimated = baseSpeed * speedFactorFromAngle(twa);
  return Math.max(2, Number(estimated.toFixed(2)));
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function headingVectorMs(heading: number, speedKnots: number): { x: number; y: number } {
  const speedMs = knotsToMetersPerSecond(speedKnots);
  const headingRad = toRadians(heading);
  return {
    x: Math.sin(headingRad) * speedMs,
    y: Math.cos(headingRad) * speedMs,
  };
}

function toLocalXY(origin: GeoPoint, point: GeoPoint): { x: number; y: number } {
  const metersPerLatDegree = 111_320;
  const metersPerLonDegree = metersPerLatDegree * Math.cos(toRadians(origin.lat));
  return {
    x: (point.lon - origin.lon) * metersPerLonDegree,
    y: (point.lat - origin.lat) * metersPerLatDegree,
  };
}

function fromLocalXY(origin: GeoPoint, x: number, y: number): GeoPoint {
  const metersPerLatDegree = 111_320;
  const metersPerLonDegree = metersPerLatDegree * Math.cos(toRadians(origin.lat));
  return {
    lat: origin.lat + y / metersPerLatDegree,
    lon: origin.lon + x / metersPerLonDegree,
  };
}

function isPointPassingGate(point: GeoPoint, gateA: GeoPoint, gateB: GeoPoint, toleranceMeters: number): boolean {
  const b = toLocalXY(gateA, gateB);
  const p = toLocalXY(gateA, point);
  const segmentLengthSquared = b.x * b.x + b.y * b.y;

  if (segmentLengthSquared <= 0) {
    return false;
  }

  const t = (p.x * b.x + p.y * b.y) / segmentLengthSquared;
  if (t < 0 || t > 1) {
    return false;
  }

  const projX = b.x * t;
  const projY = b.y * t;
  const dist = Math.hypot(p.x - projX, p.y - projY);
  return dist <= toleranceMeters;
}

function normalizeVector(x: number, y: number): { x: number; y: number } {
  const norm = Math.hypot(x, y);
  if (norm <= 1e-6) {
    return { x: 0, y: 0 };
  }

  return { x: x / norm, y: y / norm };
}

function computeBuoyRoundingWaypoint(
  previousPoint: GeoPoint,
  buoy: GeoPoint,
  nextPoint: GeoPoint,
  radiusMeters: number,
): GeoPoint {
  const incoming = toLocalXY(buoy, previousPoint);
  const outgoing = toLocalXY(buoy, nextPoint);
  const inUnit = normalizeVector(incoming.x, incoming.y);
  const outUnit = normalizeVector(outgoing.x, outgoing.y);

  // Outside bisector forces a wider turn around the mark and prevents early corner cutting.
  let outside = normalizeVector(-(inUnit.x + outUnit.x), -(inUnit.y + outUnit.y));
  if (Math.hypot(outside.x, outside.y) <= 1e-6) {
    outside = normalizeVector(inUnit.x, inUnit.y);
  }

  return fromLocalXY(buoy, outside.x * radiusMeters, outside.y * radiusMeters);
}

function moveAlongLine(point: GeoPoint, lineBearingDegrees: number, distanceMeters: number): GeoPoint {
  return destinationPoint(point, lineBearingDegrees, distanceMeters);
}

function projectVectorAlongHeading(vector: { x: number; y: number }, headingDegrees: number): number {
  const unit = headingVectorMs(headingDegrees, 1);
  return vector.x * unit.x + vector.y * unit.y;
}

function uniquePolarAngles(polarData: BoatPolarData): number[] {
  const values = new Set<number>();

  for (const config of polarData.sailConfigs) {
    for (const twsKey of Object.keys(config.polarTable)) {
      const slice = config.polarTable[Number(twsKey)];
      for (const twaKey of Object.keys(slice)) {
        values.add(Number(twaKey));
      }
    }
  }

  return Array.from(values).sort((a, b) => a - b);
}

function computePrestartBoatPosition(
  startLine: StartLine,
  speedKnots: number,
  timeToStartSeconds: number,
  referencePoint?: GeoPoint,
): GeoPoint {
  if (!startLine.committeeBoatA || !startLine.committeeBoatB) {
    return { lat: 43.5804, lon: 7.1292 };
  }

  const midpoint = {
    lat: (startLine.committeeBoatA.lat + startLine.committeeBoatB.lat) / 2,
    lon: (startLine.committeeBoatA.lon + startLine.committeeBoatB.lon) / 2,
  };
  const deltaLat = startLine.committeeBoatB.lat - startLine.committeeBoatA.lat;
  const deltaLon = startLine.committeeBoatB.lon - startLine.committeeBoatA.lon;
  const lineBearingDegrees = (Math.atan2(deltaLon, deltaLat) * 180) / Math.PI;
  const southSideNormal = computePrestartNormal(startLine, lineBearingDegrees, midpoint, referencePoint);
  const rawDistanceMeters = knotsToMetersPerSecond(speedKnots) * timeToStartSeconds;
  const distanceMeters = Math.min(MAX_PRESTART_DISTANCE_METERS, rawDistanceMeters);

  return destinationPoint(midpoint, southSideNormal, distanceMeters);
}

function computePrestartNormal(
  startLine: StartLine,
  lineBearingDegrees: number,
  midpoint: GeoPoint,
  referencePoint?: GeoPoint,
): number {
  const optionA = lineBearingDegrees - 90;
  const optionB = lineBearingDegrees + 90;
  const probeDistanceMeters = 80;
  const probeA = destinationPoint(midpoint, optionA, probeDistanceMeters);
  const probeB = destinationPoint(midpoint, optionB, probeDistanceMeters);

  // Prefer the side where the current boat already is to avoid jumping onto land.
  if (referencePoint) {
    const distToA = haversineDistance(referencePoint, probeA);
    const distToB = haversineDistance(referencePoint, probeB);
    return distToA <= distToB ? optionA : optionB;
  }

  const firstCourseBuoy = startLine.courseBuoys.find((buoy): buoy is GeoPoint => buoy != null) ?? null;
  if (!firstCourseBuoy) {
    return optionA;
  }

  // Choose the side opposite the first mark so the boat starts before the line.
  const distA = haversineDistance(probeA, firstCourseBuoy);
  const distB = haversineDistance(probeB, firstCourseBuoy);

  return distA >= distB ? optionA : optionB;
}

const DEFAULT_BOAT_POSITION: GeoPoint = computeInitialBoatPosition(DEFAULT_START_LINE, DEFAULT_SIMULATION_SPEED);

export class SimulationService {
  private boatState: BoatState = {
    ...DEFAULT_BOAT_POSITION,
    speed: DEFAULT_SIMULATION_SPEED,
    heading: DEFAULT_SIMULATION_HEADING,
  };

  private startLine: StartLine = DEFAULT_START_LINE;

  private boatPolarData: BoatPolarData = DEFAULT_BOAT_POLAR_DATA;

  private simulation: SimulationState = {
    isRunning: false,
    speed: DEFAULT_SIMULATION_SPEED,
    heading: DEFAULT_SIMULATION_HEADING,
    autoPilotEnabled: true,
  };

  private startTime = new Date(Date.now() + DEFAULT_TIME_TO_START_SECONDS * 1000);

  private regattaName = "Regate_Entrainement";

  private currentTime = new Date();

  private marine: MarineState = null;

  private lastTick = Date.now();

  private weatherFetchAt = 0;

  private waypointIndex = 0;

  private tackSide: 1 | -1 = 1;

  private tackTicks = 0;

  private stagnationTicks = 0;

  private lastWaypointDistance: number | null = null;

  private activeRoutePoints: GeoPoint[] = [];

  private activeRouteCursor = 1;

  private activeRouteForWaypointIndex = -1;

  private buoyRoundingWaypoint: GeoPoint | null = null;

  private buoyRoundingForWaypointIndex = -1;

  private buoyRoundingReached = false;

  private buildPrestartApproachPlan(): PrestartApproachPlan | null {
    if (!this.startLine.committeeBoatA || !this.startLine.committeeBoatB) {
      return null;
    }

    const startMs = this.startTime.getTime();
    const currentMs = this.currentTime.getTime();
    const timeRemainingSeconds = Math.max(0, (startMs - currentMs) / 1000);
    const firstCourseBuoy = this.startLine.courseBuoys.find((buoy): buoy is GeoPoint => buoy != null) ?? null;
    const crossingPoint = getStartLineCrossingPoint(this.startLine);
    if (!crossingPoint) {
      return null;
    }
    const attackTarget = firstCourseBuoy ?? crossingPoint;
    const lineBearingDegrees = computeBearingDegrees(this.startLine.committeeBoatA, this.startLine.committeeBoatB);
    const prestartNormal = computePrestartNormal(this.startLine, lineBearingDegrees, crossingPoint, this.boatState);
    const lineDirectionBearing = normalizeHeadingDegrees(lineBearingDegrees);
    const towardLineBearing = normalizeHeadingDegrees(prestartNormal + 180);

    const windDirection = this.marine?.windDirection ?? null;
    const windSpeedKnots = this.marine?.windSpeed != null ? this.marine.windSpeed * 1.94384 : null;
    const currentVector = this.marine
      ? headingVectorMs(this.marine.currentDirection, this.marine.currentSpeedKnots)
      : { x: 0, y: 0 };
    const windDriftVector =
      windDirection == null || windSpeedKnots == null
        ? { x: 0, y: 0 }
        : headingVectorMs(normalizeHeadingDegrees(windDirection + 180), windSpeedKnots * PRESTART_WIND_DRIFT_FACTOR);
    const towardLineDriftMs = Math.max(
      0,
      projectVectorAlongHeading(
        {
          x: currentVector.x + windDriftVector.x,
          y: currentVector.y + windDriftVector.y,
        },
        towardLineBearing,
      ),
    );
    const dynamicHoldDistanceMeters = Math.max(
      PRESTART_MIN_HOLD_DISTANCE_METERS,
      Math.min(
        PRESTART_MAX_HOLD_DISTANCE_METERS,
        PRESTART_BASE_SEPARATION_METERS + towardLineDriftMs * PRESTART_DRIFT_LOOKAHEAD_SECONDS,
      ),
    );
    const holdingPatternHalfLengthMeters = Math.max(
      PRESTART_HOLD_PATTERN_BASE_METERS,
      Math.min(PRESTART_HOLD_PATTERN_MAX_METERS, dynamicHoldDistanceMeters * 0.7),
    );
    const holdingCenter = destinationPoint(crossingPoint, prestartNormal, dynamicHoldDistanceMeters);
    const holdingPortPoint = moveAlongLine(
      holdingCenter,
      normalizeHeadingDegrees(lineDirectionBearing - 180),
      holdingPatternHalfLengthMeters,
    );
    const holdingStarboardPoint = moveAlongLine(
      holdingCenter,
      lineDirectionBearing,
      holdingPatternHalfLengthMeters,
    );

    const runUpHeading = computeBearingDegrees(holdingCenter, attackTarget);
    const crossingSpeedKnots =
      windDirection == null || windSpeedKnots == null
        ? this.simulation.speed
        : Math.max(
            this.simulation.speed,
            polarLookup(
              windSpeedKnots,
              smallestAngleDegrees(runUpHeading, windDirection),
              this.boatPolarData.sailConfigs[this.boatPolarData.activeSailConfigIndex]?.polarTable ?? DEFAULT_BOAT_POLAR_DATA.sailConfigs[0].polarTable,
            ),
          );
    const boatRunUpVector = headingVectorMs(runUpHeading, crossingSpeedKnots);
    const overGroundTowardLineMs = Math.max(
      0.2,
      projectVectorAlongHeading(
        {
          x: boatRunUpVector.x + currentVector.x,
          y: boatRunUpVector.y + currentVector.y,
        },
        towardLineBearing,
      ),
    );
    const runUpDistanceMeters = Math.max(
      dynamicHoldDistanceMeters + 35,
      dynamicHoldDistanceMeters + overGroundTowardLineMs * PRESTART_RUNUP_SECONDS,
    );
    const runUpPoint = destinationPoint(crossingPoint, prestartNormal, runUpDistanceMeters);
    const holdingPhase = timeRemainingSeconds > PRESTART_RUNUP_SECONDS + 4;
    const holdingCycleIndex = Math.floor(Math.max(0, timeRemainingSeconds - PRESTART_RUNUP_SECONDS) / 18) % 2;
    const distanceToPortHold = haversineDistance(this.boatState, holdingPortPoint);
    const distanceToStarboardHold = haversineDistance(this.boatState, holdingStarboardPoint);
    const preferredHoldPoint = distanceToPortHold <= distanceToStarboardHold ? holdingPortPoint : holdingStarboardPoint;
    const holdingTarget =
      timeRemainingSeconds <= PRESTART_FINAL_SETUP_SECONDS
        ? holdingCenter
        : Math.min(distanceToPortHold, distanceToStarboardHold) <= PRESTART_HOLD_SWITCH_DISTANCE_METERS
          ? holdingCycleIndex === 0
            ? holdingPortPoint
            : holdingStarboardPoint
          : preferredHoldPoint;
    const attackPhase = timeRemainingSeconds <= PRESTART_ATTACK_SECONDS;
    const currentTarget = attackPhase
      ? attackTarget
      : holdingPhase
        ? holdingTarget
        : haversineDistance(this.boatState, runUpPoint) > ARRIVAL_RADIUS_METERS
          ? runUpPoint
          : crossingPoint;

    return {
      holdingCenter,
      holdingPortPoint,
      holdingStarboardPoint,
      runUpPoint,
      crossingPoint,
      attackTarget,
      currentTarget,
      mode: attackPhase ? "attack" : holdingPhase ? "holding" : "run-up",
      recommendedCrossingSpeedKnots: Number(crossingSpeedKnots.toFixed(1)),
      prestartNormal,
      path: [holdingPortPoint, holdingStarboardPoint, runUpPoint, crossingPoint, attackTarget],
    };
  }

  constructor(private readonly weatherApiKey?: string) {
    const saved = loadPersistedConfig();

    if (saved) {
      this.startLine = normalizeStartLine(saved.startLine);
      this.regattaName = saved.regattaName;
      this.boatPolarData = saved.boatPolarData ?? DEFAULT_BOAT_POLAR_DATA;
      this.boatState = {
        ...computeInitialBoatPosition(this.startLine, DEFAULT_SIMULATION_SPEED),
        speed: DEFAULT_SIMULATION_SPEED,
        heading: DEFAULT_SIMULATION_HEADING,
      };
    }

    void this.refreshWeather();

    setInterval(() => {
      this.tick();
    }, 500);
  }

  getSnapshot(): AppSnapshot {
    const currentTime = this.currentTime.toISOString();
    const startTime = this.startTime.toISOString();
    const prestartPlan = this.buildPrestartApproachPlan();

    return {
      boatState: this.boatState,
      startLine: this.startLine,
      raceState: {
        startTime,
        currentTime,
        regattaName: this.regattaName,
      },
      simulation: this.simulation,
      wind: this.toWindState(),
      marine: this.marine,
      metrics: computeApproachMetrics({
        boatState: this.boatState,
        startLine: this.startLine,
        startTime,
        currentTime,
        nextWaypoint: this.getOrderedCourseTargets()[this.waypointIndex]?.point ?? null,
        prestartTargetPoint: prestartPlan?.currentTarget ?? null,
        prestartMode: prestartPlan?.mode ?? null,
        prestartTrace: prestartPlan?.path ?? [],
        recommendedCrossingSpeedKnots: prestartPlan?.recommendedCrossingSpeedKnots ?? null,
      }),
      coursePlan: this.buildCoursePlan(),
      boatPolarData: this.boatPolarData,
    };
  }

  setStartLine(line: StartLine): AppSnapshot {
    this.startLine = normalizeStartLine(line);
    this.resetAutopilotProgress();
    savePersistedConfig({
      regattaName: this.regattaName,
      startLine: this.startLine,
      boatPolarData: this.boatPolarData,
    });

    return this.getSnapshot();
  }

  setStartTime(startTime: string): AppSnapshot {
    this.startTime = new Date(startTime);
    return this.getSnapshot();
  }

  setRegattaName(regattaName: string): AppSnapshot {
    const trimmed = regattaName.trim();
    this.regattaName = trimmed.length > 0 ? trimmed : this.regattaName;
    savePersistedConfig({
      regattaName: this.regattaName,
      startLine: this.startLine,
      boatPolarData: this.boatPolarData,
    });
    return this.getSnapshot();
  }

  importBuoysConfig(config: { regattaName?: string; startLine: StartLine }): AppSnapshot {
    this.startLine = normalizeStartLine(config.startLine);
    this.resetAutopilotProgress();

    if (config.regattaName) {
      const trimmed = config.regattaName.trim();
      if (trimmed.length > 0) {
        this.regattaName = trimmed;
      }
    }

    savePersistedConfig({
      regattaName: this.regattaName,
      startLine: this.startLine,
      boatPolarData: this.boatPolarData,
    });
    return this.getSnapshot();
  }

  setBoatPolarData(polarData: BoatPolarData): AppSnapshot {
    this.boatPolarData = polarData;
    savePersistedConfig({
      regattaName: this.regattaName,
      startLine: this.startLine,
      boatPolarData: this.boatPolarData,
    });
    return this.getSnapshot();
  }

  updateSimulation(control: Partial<SimulationState>): AppSnapshot {
    this.simulation = {
      ...this.simulation,
      ...control,
    };
    this.boatState = {
      ...this.boatState,
      speed: this.simulation.speed,
      heading: this.simulation.heading,
    };

    if (typeof control.autoPilotEnabled === "boolean" && control.autoPilotEnabled) {
      this.resetAutopilotProgress();
    }

    return this.getSnapshot();
  }

  stopSimulation(): AppSnapshot {
    this.simulation = {
      ...this.simulation,
      isRunning: false,
    };
    this.resetAutopilotProgress();
    return this.getSnapshot();
  }

  resetSimulation(): AppSnapshot {
    const resetPosition = computeInitialBoatPosition(this.startLine, DEFAULT_SIMULATION_SPEED);
    this.boatState = {
      ...resetPosition,
      speed: DEFAULT_SIMULATION_SPEED,
      heading: DEFAULT_SIMULATION_HEADING,
    };
    this.simulation = {
      isRunning: false,
      speed: DEFAULT_SIMULATION_SPEED,
      heading: DEFAULT_SIMULATION_HEADING,
      autoPilotEnabled: true,
    };
    this.startTime = new Date(Date.now() + DEFAULT_TIME_TO_START_SECONDS * 1000);
    this.currentTime = new Date();
    this.resetAutopilotProgress();
    return this.getSnapshot();
  }

  setBoatPosition(position: GeoPoint): AppSnapshot {
    this.boatState = {
      ...this.boatState,
      ...position,
    };
    this.resetAutopilotProgress();

    return this.getSnapshot();
  }

  setPrestartApproach(minutesToStart: number): AppSnapshot {
    const clampedMinutes = Math.max(1, Math.min(30, Math.round(minutesToStart)));
    const timeToStartSeconds = clampedMinutes * 60;
    const approachSpeed = Math.max(0.1, this.simulation.speed);
    const nextBoatPosition = computePrestartBoatPosition(
      this.startLine,
      approachSpeed,
      timeToStartSeconds,
      this.boatState,
    );

    const lineMidpoint =
      this.startLine.committeeBoatA && this.startLine.committeeBoatB
        ? {
            lat: (this.startLine.committeeBoatA.lat + this.startLine.committeeBoatB.lat) / 2,
            lon: (this.startLine.committeeBoatA.lon + this.startLine.committeeBoatB.lon) / 2,
          }
        : null;

    const firstTarget = this.getOrderedCourseTargets()[0]?.point ?? lineMidpoint;
    const nextHeading = firstTarget ? computeBearingDegrees(nextBoatPosition, firstTarget) : this.simulation.heading;

    this.boatState = {
      ...this.boatState,
      ...nextBoatPosition,
      speed: this.simulation.speed,
      heading: nextHeading,
    };

    this.simulation = {
      ...this.simulation,
      heading: nextHeading,
    };

    this.startTime = new Date(Date.now() + timeToStartSeconds * 1000);
    this.currentTime = new Date();
    this.resetAutopilotProgress();

    return this.getSnapshot();
  }

  async refreshWeather(): Promise<AppSnapshot> {
    this.marine = await fetchMarineConditions(this.boatState);
    this.weatherFetchAt = Date.now();
    return this.getSnapshot();
  }

  private toWindState(): WindState {
    if (!this.marine) {
      return null;
    }

    return {
      speed: this.marine.windSpeed,
      direction: this.marine.windDirection,
      source: this.marine.source,
      updatedAt: this.marine.updatedAt,
    };
  }

  private tick(): void {
    const now = Date.now();
    const deltaSeconds = (now - this.lastTick) / 1000;

    this.currentTime = new Date(now);

    if (this.simulation.isRunning) {
      if (this.simulation.autoPilotEnabled) {
        this.tickAutopilot(deltaSeconds);
      } else {
        const distance = knotsToMetersPerSecond(this.simulation.speed) * deltaSeconds;
        const nextPoint = destinationPoint(this.boatState, this.simulation.heading, distance);

        this.boatState = {
          ...this.boatState,
          ...nextPoint,
          speed: this.simulation.speed,
          heading: this.simulation.heading,
        };
      }
    }

    this.lastTick = now;

    if (now - this.weatherFetchAt > 5 * 60 * 1000) {
      void this.refreshWeather();
    }
  }

  private getOrderedCourseTargets(): Array<{ label: string; point: GeoPoint; type: "start-line" | "buoy" | "finish-line" }> {
    const targets: Array<{ label: string; point: GeoPoint; type: "start-line" | "buoy" | "finish-line" }> = [];

    const startLineCrossingPoint = getStartLineCrossingPoint(this.startLine);
    if (startLineCrossingPoint) {
      targets.push({
        label: "Franchir ligne de départ",
        point: startLineCrossingPoint,
        type: "start-line",
      });
    }

    const buoyTargets: Array<{ label: string; point: GeoPoint; type: "buoy" | "finish-line" }> = this.startLine.courseBuoys
      .map((point, index) => (point ? { label: `Parcours ${index + 1}`, point, type: "buoy" as const } : null))
      .filter((target): target is { label: string; point: GeoPoint; type: "buoy" } => target != null);

    const finishA = this.startLine.finishBuoys[0];
    const finishB = this.startLine.finishBuoys[1];

    if (finishA && finishB) {
      buoyTargets.push({
        label: "Ligne d'arrivée",
        point: {
          lat: (finishA.lat + finishB.lat) / 2,
          lon: (finishA.lon + finishB.lon) / 2,
        },
        type: "finish-line",
      });
    }

    targets.push(...buoyTargets);
    return targets;
  }

  private resetAutopilotProgress(): void {
    this.waypointIndex = 0;
    this.tackSide = 1;
    this.tackTicks = 0;
    this.stagnationTicks = 0;
    this.lastWaypointDistance = null;
    this.activeRoutePoints = [];
    this.activeRouteCursor = 1;
    this.activeRouteForWaypointIndex = -1;
    this.buoyRoundingWaypoint = null;
    this.buoyRoundingForWaypointIndex = -1;
    this.buoyRoundingReached = false;
  }

  private ensureBuoyRoundingWaypoint(
    targets: Array<{ label: string; point: GeoPoint; type: "start-line" | "buoy" | "finish-line" }>,
    activeTarget: { label: string; point: GeoPoint; type: "start-line" | "buoy" | "finish-line" },
  ): void {
    if (activeTarget.type !== "buoy") {
      this.buoyRoundingWaypoint = null;
      this.buoyRoundingForWaypointIndex = -1;
      this.buoyRoundingReached = false;
      return;
    }

    if (this.buoyRoundingForWaypointIndex === this.waypointIndex && this.buoyRoundingWaypoint) {
      return;
    }

    const previousPoint = targets[this.waypointIndex - 1]?.point ?? this.boatState;
    const nextPoint = targets[this.waypointIndex + 1]?.point ?? activeTarget.point;
    this.buoyRoundingWaypoint = computeBuoyRoundingWaypoint(
      previousPoint,
      activeTarget.point,
      nextPoint,
      BUOY_ROUNDING_RADIUS_METERS,
    );
    this.buoyRoundingForWaypointIndex = this.waypointIndex;
    this.buoyRoundingReached = false;
  }

  private ensureActiveRoute(mainTarget: GeoPoint): void {
    if (this.activeRouteForWaypointIndex === this.waypointIndex && this.activeRoutePoints.length >= 2) {
      return;
    }

    const optimized = this.buildOptimalRoute(mainTarget).route;
    this.activeRoutePoints = optimized.length >= 2 ? optimized : [this.boatState, mainTarget];
    this.activeRouteCursor = 1;
    this.activeRouteForWaypointIndex = this.waypointIndex;
  }

  private tickAutopilot(deltaSeconds: number): void {
    const targets = this.getOrderedCourseTargets();
    if (targets.length === 0) {
      const distance = knotsToMetersPerSecond(this.simulation.speed) * deltaSeconds;
      const nextPoint = destinationPoint(this.boatState, this.simulation.heading, distance);
      this.boatState = {
        ...this.boatState,
        ...nextPoint,
        speed: this.simulation.speed,
        heading: this.simulation.heading,
      };
      return;
    }

    if (this.waypointIndex >= targets.length) {
      this.simulation = { ...this.simulation, isRunning: false };
      return;
    }

    const activeTarget = targets[this.waypointIndex];
    const target = activeTarget.point;
    const routeOptimization = this.buildOptimalRoute(target);
    const isPrestartPhase = activeTarget.type === "start-line" && this.currentTime.getTime() < this.startTime.getTime();
    const prestartPlan = isPrestartPhase ? this.buildPrestartApproachPlan() : null;

    if (!prestartPlan) {
      this.ensureActiveRoute(target);
    } else {
      this.activeRoutePoints = [];
      this.activeRouteCursor = 1;
      this.activeRouteForWaypointIndex = -1;
    }
    this.ensureBuoyRoundingWaypoint(targets, activeTarget);

    if (this.activeRouteCursor >= this.activeRoutePoints.length) {
      this.activeRouteCursor = this.activeRoutePoints.length - 1;
    }

    let navTarget = prestartPlan?.currentTarget ?? this.activeRoutePoints[this.activeRouteCursor] ?? target;
    if (
      activeTarget.type === "buoy" &&
      this.buoyRoundingWaypoint &&
      !this.buoyRoundingReached &&
      this.activeRouteCursor >= this.activeRoutePoints.length - 1
    ) {
      const distanceToBuoy = haversineDistance(this.boatState, target);
      if (distanceToBuoy <= BUOY_ROUNDING_TRIGGER_METERS) {
        navTarget = this.buoyRoundingWaypoint;
      }
    }
    let distanceBefore = haversineDistance(this.boatState, navTarget);

    if (!prestartPlan && distanceBefore <= ARRIVAL_RADIUS_METERS && this.activeRouteCursor < this.activeRoutePoints.length - 1) {
      this.activeRouteCursor += 1;
      navTarget = this.activeRoutePoints[this.activeRouteCursor] ?? target;
      distanceBefore = haversineDistance(this.boatState, navTarget);
    }

    if (!prestartPlan && distanceBefore <= ARRIVAL_RADIUS_METERS && this.activeRouteCursor >= this.activeRoutePoints.length - 1) {
      if (activeTarget.type === "start-line") {
        if (this.startLine.committeeBoatA && this.startLine.committeeBoatB) {
          const passedStartGate = isPointPassingGate(
            this.boatState,
            this.startLine.committeeBoatA,
            this.startLine.committeeBoatB,
            GATE_TOLERANCE_METERS,
          );
          if (passedStartGate) {
            this.waypointIndex += 1;
            this.tackTicks = 0;
            this.stagnationTicks = 0;
            this.lastWaypointDistance = null;
            this.activeRoutePoints = [];
            this.activeRouteCursor = 1;
            this.activeRouteForWaypointIndex = -1;
            return;
          }
        }
      } else if (activeTarget.type === "finish-line") {
        const finishLineAsStartLine: StartLine = {
          committeeBoatA: this.startLine.finishBuoys[0] ?? null,
          committeeBoatB: this.startLine.finishBuoys[1] ?? null,
          courseBuoys: [],
          finishBuoys: [],
        };
        const distanceToFinishLine = distancePointToLine(this.boatState, finishLineAsStartLine);
        if (distanceToFinishLine == null || distanceToFinishLine > ARRIVAL_RADIUS_METERS) {
          // Continue to cross the line properly before validating finish.
        } else {
          this.waypointIndex += 1;
          this.tackTicks = 0;
          this.stagnationTicks = 0;
          this.lastWaypointDistance = null;
          this.activeRoutePoints = [];
          this.activeRouteCursor = 1;
          this.activeRouteForWaypointIndex = -1;
          return;
        }
      } else if (activeTarget.type === "buoy") {
        if (!this.buoyRoundingReached) {
          // Do not validate the mark until the outside rounding waypoint has been reached.
        } else {
          this.waypointIndex += 1;
          this.tackTicks = 0;
          this.stagnationTicks = 0;
          this.lastWaypointDistance = null;
          this.activeRoutePoints = [];
          this.activeRouteCursor = 1;
          this.activeRouteForWaypointIndex = -1;
          this.buoyRoundingWaypoint = null;
          this.buoyRoundingForWaypointIndex = -1;
          this.buoyRoundingReached = false;
          return;
        }
      } else {
        this.waypointIndex += 1;
        this.tackTicks = 0;
        this.stagnationTicks = 0;
        this.lastWaypointDistance = null;
        this.activeRoutePoints = [];
        this.activeRouteCursor = 1;
        this.activeRouteForWaypointIndex = -1;
        this.buoyRoundingWaypoint = null;
        this.buoyRoundingForWaypointIndex = -1;
        this.buoyRoundingReached = false;
        return;
      }
    }

    const desiredHeading = computeBearingDegrees(this.boatState, navTarget);
    const windDirection = this.marine?.windDirection ?? null;
    const windSpeedKnots = this.marine?.windSpeed != null ? this.marine.windSpeed * 1.94384 : null;
    const minSailableAngle = getMinimumSailableAngleDegrees(this.boatPolarData, windSpeedKnots);
    const noGo = windDirection == null ? false : isNoGo(desiredHeading, windDirection, minSailableAngle);
    let heading = desiredHeading;

    if (windDirection != null) {
      if (routeOptimization.mode === "upwind" && routeOptimization.targetAngleDegrees != null) {
        const fixedAngleHeading = chooseBestFixedAngleHeading(
          desiredHeading,
          windDirection,
          routeOptimization.targetAngleDegrees,
        );
        heading = fixedAngleHeading.heading;
        this.tackSide = fixedAngleHeading.tackSide;
      } else {
        heading = computeSailableHeading(desiredHeading, windDirection, this.tackSide, minSailableAngle);
      }
    }

    const estimatedSpeed = estimateBoatSpeedKnots(this.simulation.speed, heading, windDirection);
    const travelDistance = knotsToMetersPerSecond(estimatedSpeed) * deltaSeconds;
    let nextPoint = destinationPoint(this.boatState, heading, travelDistance);
    const distanceAfter = haversineDistance(nextPoint, navTarget);

    if (prestartPlan && this.startLine.committeeBoatA && this.startLine.committeeBoatB) {
      const projected = projectPointOnLine(nextPoint, this.startLine);
      const distToLine = distancePointToLine(nextPoint, this.startLine);
      const insideGate = isPointPassingGate(nextPoint, this.startLine.committeeBoatA, this.startLine.committeeBoatB, GATE_TOLERANCE_METERS);

      if (projected && distToLine != null && distToLine <= PRESTART_NO_CROSS_BUFFER_METERS && insideGate) {
        nextPoint = destinationPoint(projected, prestartPlan.prestartNormal, PRESTART_NO_CROSS_BUFFER_METERS);
      }
    }

    if (activeTarget.type === "buoy" && this.buoyRoundingWaypoint && !this.buoyRoundingReached) {
      const distanceToRounding = haversineDistance(nextPoint, this.buoyRoundingWaypoint);
      if (distanceToRounding <= ARRIVAL_RADIUS_METERS) {
        this.buoyRoundingReached = true;
      }
    }

    if (noGo || routeOptimization.mode === "upwind") {
      this.tackTicks += 1;
      if (this.lastWaypointDistance != null && distanceAfter > this.lastWaypointDistance + 1) {
        this.stagnationTicks += 1;
      } else {
        this.stagnationTicks = 0;
      }

      if (this.tackTicks >= AUTO_TACK_SWITCH_TICKS || this.stagnationTicks >= AUTO_STAGNATION_SWITCH_TICKS) {
        this.tackSide = this.tackSide === 1 ? -1 : 1;
        this.tackTicks = 0;
        this.stagnationTicks = 0;
      }
    } else {
      this.tackTicks = 0;
      this.stagnationTicks = 0;
    }

    this.lastWaypointDistance = distanceAfter;

    this.boatState = {
      ...this.boatState,
      ...nextPoint,
      speed: estimatedSpeed,
      heading,
    };

    if (!prestartPlan && distanceAfter <= ARRIVAL_RADIUS_METERS) {
      if (this.activeRouteCursor < this.activeRoutePoints.length - 1) {
        this.activeRouteCursor += 1;
      } else {
        if (activeTarget.type === "start-line") {
          if (this.startLine.committeeBoatA && this.startLine.committeeBoatB) {
            const passedStartGate = isPointPassingGate(
              nextPoint,
              this.startLine.committeeBoatA,
              this.startLine.committeeBoatB,
              GATE_TOLERANCE_METERS,
            );

            if (passedStartGate) {
              this.waypointIndex += 1;
              this.activeRoutePoints = [];
              this.activeRouteCursor = 1;
              this.activeRouteForWaypointIndex = -1;
            }
          }
        } else if (activeTarget.type === "finish-line") {
          const finishLineAsStartLine: StartLine = {
            committeeBoatA: this.startLine.finishBuoys[0] ?? null,
            committeeBoatB: this.startLine.finishBuoys[1] ?? null,
            courseBuoys: [],
            finishBuoys: [],
          };
          const projected = projectPointOnLine(nextPoint, finishLineAsStartLine);
          const distToLine = distancePointToLine(nextPoint, finishLineAsStartLine);

          if (projected && distToLine != null && distToLine <= ARRIVAL_RADIUS_METERS) {
            this.waypointIndex += 1;
            this.activeRoutePoints = [];
            this.activeRouteCursor = 1;
            this.activeRouteForWaypointIndex = -1;
          }
        } else if (activeTarget.type === "buoy") {
          if (!this.buoyRoundingReached) {
            // Keep current waypoint active until rounded from the outside.
          } else {
            this.waypointIndex += 1;
            this.activeRoutePoints = [];
            this.activeRouteCursor = 1;
            this.activeRouteForWaypointIndex = -1;
            this.buoyRoundingWaypoint = null;
            this.buoyRoundingForWaypointIndex = -1;
            this.buoyRoundingReached = false;
          }
        } else {
          this.waypointIndex += 1;
          this.activeRoutePoints = [];
          this.activeRouteCursor = 1;
          this.activeRouteForWaypointIndex = -1;
          this.buoyRoundingWaypoint = null;
          this.buoyRoundingForWaypointIndex = -1;
          this.buoyRoundingReached = false;
        }
      }

      this.tackTicks = 0;
      this.stagnationTicks = 0;
      this.lastWaypointDistance = null;
    }
  }

  private buildCoursePlan(): CoursePlan {
    const targets = this.getOrderedCourseTargets();
    if (targets.length === 0) {
      return null;
    }

    let fromPoint: GeoPoint = this.boatState;
    const windDirection = this.marine?.windDirection ?? null;
    const windSpeedKnots = this.marine?.windSpeed != null ? this.marine.windSpeed * 1.94384 : null;
    const minSailableAngle = getMinimumSailableAngleDegrees(this.boatPolarData, windSpeedKnots);

    const legs = targets.map((target, index) => {
      const desiredHeading = computeBearingDegrees(fromPoint, target.point);
      const sailingHeading =
        windDirection == null
          ? desiredHeading
          : computeSailableHeading(desiredHeading, windDirection, this.tackSide, minSailableAngle);
      const angleToWind = windDirection == null ? 90 : smallestAngleDegrees(sailingHeading, windDirection);
      const pointOfSail = classifyPointOfSail(angleToWind);
      const estimatedSpeedKnots = estimateBoatSpeedKnots(this.simulation.speed, sailingHeading, windDirection);
      const distanceMeters = haversineDistance(fromPoint, target.point);
      const estimatedDurationSeconds = distanceMeters / knotsToMetersPerSecond(Math.max(0.1, estimatedSpeedKnots));

      fromPoint = target.point;

      return {
        legNumber: index + 1,
        targetLabel: target.label,
        headingDegrees: Number(sailingHeading.toFixed(1)),
        pointOfSail,
        estimatedSpeedKnots,
        distanceMeters: Number(distanceMeters.toFixed(1)),
        estimatedDurationSeconds: Number(estimatedDurationSeconds.toFixed(1)),
      };
    });

    const nextTarget = targets[Math.min(this.waypointIndex, targets.length - 1)]?.point ?? targets[0].point;
    const activeLegNumber = this.waypointIndex < targets.length ? this.waypointIndex + 1 : null;
    const remainingDistanceToNextTargetMeters =
      this.waypointIndex < targets.length ? Number(haversineDistance(this.boatState, nextTarget).toFixed(1)) : null;
    const routeOptimization = this.buildOptimalRoute(nextTarget);
    const activeRouteTarget =
      this.activeRouteForWaypointIndex === this.waypointIndex
        ? this.activeRoutePoints[this.activeRouteCursor] ?? nextTarget
        : routeOptimization.route[1] ?? nextTarget;

    return {
      generatedAt: new Date().toISOString(),
      windDirectionDegrees: windDirection == null ? null : Number(windDirection.toFixed(1)),
      minimumSailableAngleDegrees: Number(minSailableAngle.toFixed(1)),
      routingMode: routeOptimization.mode,
      optimalBords: routeOptimization.bords,
      optimalRoute: routeOptimization.route,
      activeRouteTarget,
      activeLegNumber,
      remainingDistanceToNextTargetMeters,
      recommendedSailConfigIndex: routeOptimization.recommendedSailConfigIndex,
      recommendedSailConfigName: routeOptimization.recommendedSailConfigName,
      legs,
    };
  }

  private buildOptimalRoute(target: GeoPoint): {
    mode: "upwind" | "downwind" | "direct";
    bords: number;
    route: GeoPoint[];
    targetAngleDegrees: number | null;
    recommendedSailConfigIndex: number | null;
    recommendedSailConfigName: string | null;
  } {
    const windDirection = this.marine?.windDirection;
    const windSpeedKnots = (this.marine?.windSpeed ?? 0) * 1.94384;
    const directBearing = computeBearingDegrees(this.boatState, target);
    const distanceMeters = haversineDistance(this.boatState, target);

    if (windDirection == null || windSpeedKnots <= 0.2) {
      return {
        mode: "direct",
        bords: 0,
        route: [this.boatState, target],
        targetAngleDegrees: null,
        recommendedSailConfigIndex: this.boatPolarData.activeSailConfigIndex,
        recommendedSailConfigName:
          this.boatPolarData.sailConfigs[this.boatPolarData.activeSailConfigIndex]?.name ?? null,
      };
    }

    const directTwa = smallestAngleDegrees(directBearing, windDirection);
    const mode: "upwind" | "downwind" | "direct" =
      directTwa < UPWIND_THRESHOLD_DEGREES
        ? "upwind"
        : directTwa > DOWNWIND_THRESHOLD_DEGREES
          ? "downwind"
          : "direct";

    const candidateAngles = uniquePolarAngles(this.boatPolarData).filter((angle) => angle >= 40 && angle <= 170);
    const currentVector = this.marine
      ? headingVectorMs(this.marine.currentDirection, this.marine.currentSpeedKnots)
      : { x: 0, y: 0 };

    let bestConfigIndex = this.boatPolarData.activeSailConfigIndex;
    let bestScore = -Infinity;
    let bestHeading = directBearing;
    let bestAngle = directTwa;

    this.boatPolarData.sailConfigs.forEach((config, index) => {
      let configBest = -Infinity;

      if (mode === "direct") {
        const twa = smallestAngleDegrees(directBearing, windDirection);
        const boatSpeedKnots = polarLookup(windSpeedKnots, twa, config.polarTable);
        const v = headingVectorMs(directBearing, boatSpeedKnots);
        const bearingRad = toRadians(directBearing);
        const projection =
          (v.x + currentVector.x) * Math.sin(bearingRad) + (v.y + currentVector.y) * Math.cos(bearingRad);
        configBest = projection;
        if (projection > bestScore) {
          bestHeading = directBearing;
          bestAngle = twa;
        }
      } else {
        for (const angle of candidateAngles) {
          const headings = [normalizeHeadingDegrees(windDirection + angle), normalizeHeadingDegrees(windDirection - angle)];
          for (const heading of headings) {
            const boatSpeedKnots = polarLookup(windSpeedKnots, angle, config.polarTable);
            const v = headingVectorMs(heading, boatSpeedKnots);
            const bearingRad = toRadians(directBearing);
            const projection =
              (v.x + currentVector.x) * Math.sin(bearingRad) + (v.y + currentVector.y) * Math.cos(bearingRad);
            configBest = Math.max(configBest, projection);
            if (projection > bestScore) {
              bestHeading = heading;
              bestAngle = angle;
            }
          }
        }
      }

      if (configBest > bestScore) {
        bestScore = configBest;
        bestConfigIndex = index;
      }
    });

    if (mode === "direct") {
      return {
        mode,
        bords: 0,
        route: [this.boatState, target],
        targetAngleDegrees: null,
        recommendedSailConfigIndex: bestConfigIndex,
        recommendedSailConfigName: this.boatPolarData.sailConfigs[bestConfigIndex]?.name ?? null,
      };
    }

    const baseLegMeters = mode === "upwind" ? 1700 : 2200;
    const windFactor = Math.max(0.8, Math.min(1.3, windSpeedKnots / 14));
    const vmgAngle = smallestAngleDegrees(bestHeading, directBearing);
    const vmgFactor = Math.max(0.22, Math.cos(toRadians(vmgAngle)));
    const legTargetMeters = baseLegMeters * windFactor * vmgFactor;
    const bords = Math.max(1, Math.min(8, Math.round(distanceMeters / Math.max(200, legTargetMeters))));

    const localTarget = toLocalXY(this.boatState, target);
    const distance = Math.hypot(localTarget.x, localTarget.y);
    if (distance < 1) {
      return {
        mode,
        bords,
        route: [this.boatState, target],
        targetAngleDegrees: bestAngle,
        recommendedSailConfigIndex: bestConfigIndex,
        recommendedSailConfigName: this.boatPolarData.sailConfigs[bestConfigIndex]?.name ?? null,
      };
    }

    const ux = localTarget.x / distance;
    const uy = localTarget.y / distance;
    const px = -uy;
    const py = ux;
    const offsetCap = mode === "upwind" ? 1100 : 800;
    const offsetScale = mode === "upwind" ? 0.55 : 0.4;
    const offsetBase = Math.min(offsetCap, (distance / (bords + 1)) * Math.tan(toRadians(vmgAngle)) * offsetScale);

    const route: GeoPoint[] = [this.boatState];
    for (let i = 1; i <= bords; i += 1) {
      const t = i / (bords + 1);
      const along = distance * t;
      const wave = Math.sin(Math.PI * t);
      const side = i % 2 === 0 ? -1 : 1;
      const offset = side * offsetBase * wave;
      route.push(fromLocalXY(this.boatState, ux * along + px * offset, uy * along + py * offset));
    }
    route.push(target);

    return {
      mode,
      bords,
      route,
      targetAngleDegrees: bestAngle,
      recommendedSailConfigIndex: bestConfigIndex,
      recommendedSailConfigName: this.boatPolarData.sailConfigs[bestConfigIndex]?.name ?? null,
    };
  }
}
