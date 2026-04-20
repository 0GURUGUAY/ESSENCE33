import "dotenv/config";

import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";

import { createApiRouter } from "./routes/api.js";
import { SimulationService } from "./services/simulationService.js";

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
  },
});
const port = Number(process.env.PORT ?? 4000);
const simulationService = new SimulationService(process.env.OPENWEATHERMAP_API_KEY);

app.use(cors());
app.use(express.json());
app.use("/api", createApiRouter(simulationService));

app.use((error: Error, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(500).json({
    error: error.message,
  });
});

io.on("connection", (socket) => {
  socket.emit("state:update", simulationService.getSnapshot());
});

setInterval(() => {
  io.emit("state:update", simulationService.getSnapshot());
}, 500);

server.listen(port, () => {
  console.log(`ESSENCE33 backend listening on http://localhost:${port}`);
});
