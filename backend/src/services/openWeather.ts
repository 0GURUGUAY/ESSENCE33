import axios from "axios";

import type { GeoPoint, WindState } from "@essence33/shared";

export async function fetchWind(point: GeoPoint, apiKey: string): Promise<WindState> {
  const response = await axios.get("https://api.openweathermap.org/data/2.5/weather", {
    params: {
      lat: point.lat,
      lon: point.lon,
      appid: apiKey,
      units: "metric",
    },
    timeout: 4000,
  });

  return {
    speed: response.data.wind?.speed ?? 0,
    direction: response.data.wind?.deg ?? 0,
    source: "openweathermap",
    updatedAt: new Date().toISOString(),
  };
}
