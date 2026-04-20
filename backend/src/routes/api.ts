import { Router } from "express";

import type { GeoPoint, SimulationState, StartLine } from "@essence33/shared";

import { fetchMarineField } from "../services/marineWeather.js";
import { SimulationService } from "../services/simulationService.js";

export function createApiRouter(simulationService: SimulationService): Router {
  const router = Router();

  router.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  router.get("/state", (_request, response) => {
    response.json(simulationService.getSnapshot());
  });

  router.get("/weather/field", async (request, response, next) => {
    try {
      const north = Number(request.query.north);
      const south = Number(request.query.south);
      const east = Number(request.query.east);
      const west = Number(request.query.west);
      const rows = Number(request.query.rows);
      const columns = Number(request.query.columns);

      if ([north, south, east, west].some((value) => Number.isNaN(value))) {
        response.status(400).json({ error: "north, south, east and west query params are required" });
        return;
      }

      response.json(
        await fetchMarineField({
          bounds: { north, south, east, west },
          rows: Number.isNaN(rows) ? undefined : rows,
          columns: Number.isNaN(columns) ? undefined : columns,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/config/start-line", (request, response) => {
    const startLine = request.body as StartLine;
    response.json(simulationService.setStartLine(startLine));
  });

  router.post("/config/race", (request, response) => {
    const { startTime } = request.body as { startTime: string };
    response.json(simulationService.setStartTime(startTime));
  });

  router.post("/config/regatta", (request, response) => {
    const { regattaName } = request.body as { regattaName?: string };
    response.json(simulationService.setRegattaName(typeof regattaName === "string" ? regattaName : ""));
  });

  router.post("/config/import-buoys", (request, response) => {
    const payload = request.body as { regattaName?: string; startLine: StartLine };
    response.json(simulationService.importBuoysConfig(payload));
  });

  router.post("/simulation/control", (request, response) => {
    const control = request.body as Partial<SimulationState>;
    response.json(simulationService.updateSimulation(control));
  });

  router.post("/simulation/stop", (_request, response) => {
    response.json(simulationService.stopSimulation());
  });

  router.post("/simulation/reset", (_request, response) => {
    response.json(simulationService.resetSimulation());
  });

  router.post("/simulation/position", (request, response) => {
    const position = request.body as GeoPoint;
    response.json(simulationService.setBoatPosition(position));
  });

  router.post("/simulation/prestart", (request, response) => {
    const { minutes } = request.body as { minutes?: number };
    response.json(simulationService.setPrestartApproach(typeof minutes === "number" ? minutes : 5));
  });

  router.post("/weather/refresh", async (_request, response, next) => {
    try {
      response.json(await simulationService.refreshWeather());
    } catch (error) {
      next(error);
    }
  });

  router.post("/config/polar-data", (request, response) => {
    const polarData = request.body as any;
    response.json(simulationService.setBoatPolarData(polarData));
  });

  return router;
}
