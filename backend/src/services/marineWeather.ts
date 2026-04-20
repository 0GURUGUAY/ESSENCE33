import axios from "axios";

import type { GeoPoint, MarineField, MarineState, MarineVectorSample } from "@essence33/shared";
type MarineSnapshot = NonNullable<MarineState>;

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const MARINE_URL = "https://marine-api.open-meteo.com/v1/marine";
const METERS_PER_SECOND_TO_KNOTS = 1.94384;
const FIELD_CACHE_TTL_MS = 2 * 60 * 1000;

const FALLBACK_MARINE_STATE: MarineSnapshot = {
  windSpeed: 0,
  windDirection: 0,
  pressureHpa: 0,
  waveHeightMeters: 0,
  waveDirection: 0,
  wavePeriodSeconds: 0,
  currentSpeedKnots: 0,
  currentDirection: 0,
  source: "simulated",
  updatedAt: new Date().toISOString(),
};

type FieldBounds = MarineField["bounds"];

const fieldCache = new Map<string, { expiresAt: number; data: MarineField }>();

function normalizeNumber(value: number): number {
  return Number(value.toFixed(4));
}

function fieldCacheKey(bounds: FieldBounds, rows: number, columns: number): string {
  return [
    normalizeNumber(bounds.north),
    normalizeNumber(bounds.south),
    normalizeNumber(bounds.east),
    normalizeNumber(bounds.west),
    rows,
    columns,
  ].join(":");
}

function interpolate(start: number, end: number, ratio: number): number {
  return start + (end - start) * ratio;
}

async function fetchPointMarineSample(point: GeoPoint): Promise<MarineVectorSample> {
  const data = await fetchMarineConditions(point);
  const fallback = data ?? {
    windSpeed: 0,
    windDirection: 0,
    pressureHpa: 0,
    waveHeightMeters: 0,
    waveDirection: 0,
    wavePeriodSeconds: 0,
    currentSpeedKnots: 0,
    currentDirection: 0,
    source: "open-meteo" as const,
    updatedAt: new Date().toISOString(),
  };

  return {
    point,
    windSpeed: fallback.windSpeed,
    windDirection: fallback.windDirection,
    currentSpeedKnots: fallback.currentSpeedKnots,
    currentDirection: fallback.currentDirection,
    pressureHpa: fallback.pressureHpa,
    waveHeightMeters: fallback.waveHeightMeters,
  };
}

export async function fetchMarineConditions(point: GeoPoint): Promise<MarineState> {
  try {
    const [forecastResponse, marineResponse] = await Promise.all([
      axios.get(FORECAST_URL, {
        params: {
          latitude: point.lat,
          longitude: point.lon,
          current: "wind_speed_10m,wind_direction_10m,surface_pressure",
        },
        timeout: 5000,
      }),
      axios.get(MARINE_URL, {
        params: {
          latitude: point.lat,
          longitude: point.lon,
          current: "wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction",
        },
        timeout: 5000,
      }),
    ]);

    const forecastCurrent = forecastResponse.data.current ?? {};
    const marineCurrent = marineResponse.data.current ?? {};

    return {
      windSpeed: forecastCurrent.wind_speed_10m ?? 0,
      windDirection: forecastCurrent.wind_direction_10m ?? 0,
      pressureHpa: forecastCurrent.surface_pressure ?? 0,
      waveHeightMeters: marineCurrent.wave_height ?? 0,
      waveDirection: marineCurrent.wave_direction ?? 0,
      wavePeriodSeconds: marineCurrent.wave_period ?? 0,
      currentSpeedKnots: (marineCurrent.ocean_current_velocity ?? 0) * METERS_PER_SECOND_TO_KNOTS,
      currentDirection: marineCurrent.ocean_current_direction ?? 0,
      source: "open-meteo",
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return {
      ...FALLBACK_MARINE_STATE,
      updatedAt: new Date().toISOString(),
    };
  }
}

export async function fetchMarineField(args: {
  bounds: FieldBounds;
  rows?: number;
  columns?: number;
}): Promise<MarineField> {
  const rows = Math.max(2, Math.min(6, args.rows ?? 3));
  const columns = Math.max(2, Math.min(6, args.columns ?? 4));
  const key = fieldCacheKey(args.bounds, rows, columns);
  const cached = fieldCache.get(key);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const samples: GeoPoint[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const latRatio = rows === 1 ? 0.5 : row / (rows - 1);
      const lonRatio = columns === 1 ? 0.5 : column / (columns - 1);

      samples.push({
        lat: interpolate(args.bounds.south, args.bounds.north, latRatio),
        lon: interpolate(args.bounds.west, args.bounds.east, lonRatio),
      });
    }
  }

  const sampleData = await Promise.all(samples.map((point) => fetchPointMarineSample(point)));
  const field: MarineField = {
    bounds: args.bounds,
    spacing: {
      rows,
      columns,
    },
    samples: sampleData,
    source: "open-meteo",
    updatedAt: new Date().toISOString(),
  };

  fieldCache.set(key, {
    expiresAt: Date.now() + FIELD_CACHE_TTL_MS,
    data: field,
  });

  return field;
}