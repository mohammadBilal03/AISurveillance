import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import { logger } from "./logger";

export type WsEvent =
  | {
      type: "detection";
      entityId: number;
      entityType: string;
      latitude: number;
      longitude: number;
      frameTimestamp: string;
      confidence: number;
      videoId: number;
      cameraId: number;
    }
  | { type: "video_progress"; videoId: number; progress: number }
  | { type: "video_complete"; videoId: number }
  | { type: "video_failed"; videoId: number; error: string }
  | { type: "entity_new"; entityId: number; entityType: string; reidId: string }
  | {
      type: "activity";
      id: number;
      message: string;
      entityType: string;
      timestamp: string;
    };

let wss: WebSocketServer | null = null;

export function initWss(server: Server): WebSocketServer {
  wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    if (url === "/api/ws" || url.startsWith("/api/ws?")) {
      wss!.handleUpgrade(req, socket, head, (ws) => {
        wss!.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", (ws) => {
    logger.info("WebSocket client connected");
    ws.send(JSON.stringify({ type: "connected", ts: new Date().toISOString() }));
    ws.on("close", () => logger.info("WebSocket client disconnected"));
    ws.on("error", (err) => logger.warn({ err }, "WebSocket client error"));
  });

  logger.info("WebSocket server ready at /api/ws");
  return wss;
}

export function broadcast(event: WsEvent): void {
  if (!wss || wss.clients.size === 0) return;
  const msg = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}
