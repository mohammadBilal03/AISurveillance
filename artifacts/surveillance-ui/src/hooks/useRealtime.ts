import { useEffect, useRef, useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetActivityFeedQueryKey,
  getGetDashboardStatsQueryKey,
  getGetEntityCountsQueryKey,
  getGetMapEntitiesQueryKey,
  getListVideosQueryKey,
} from "@workspace/api-client-react";
import type { ActivityItem, MapEntity } from "@workspace/api-client-react";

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
  | { type: "activity"; id: number; message: string; entityType: string; timestamp: string }
  | { type: "connected"; ts: string };

export type WsStatus = "connecting" | "connected" | "disconnected";

export function useRealtime(onEvent?: (event: WsEvent) => void) {
  const queryClient = useQueryClient();
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const [status, setStatus] = useState<WsStatus>("connecting");

  useEffect(() => {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}/api/ws`;
    let ws: WebSocket;
    let dead = false;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    function connect() {
      if (dead) return;
      setStatus("connecting");
      ws = new WebSocket(url);

      ws.onopen = () => {
        setStatus("connected");
      };

      ws.onmessage = (e) => {
        let event: WsEvent;
        try {
          event = JSON.parse(e.data as string) as WsEvent;
        } catch {
          return;
        }

        onEventRef.current?.(event);

        switch (event.type) {
          case "connected":
            break;

          case "activity": {
            const newItem: ActivityItem = {
              id: event.id,
              type: "detection",
              message: event.message,
              entityType: event.entityType,
              timestamp: event.timestamp,
            };
            queryClient.setQueryData<ActivityItem[]>(
              getGetActivityFeedQueryKey({ limit: 15 }),
              (prev) => {
                if (!prev) return [newItem];
                return [newItem, ...prev].slice(0, 20);
              }
            );
            break;
          }

          case "detection": {
            queryClient.setQueryData<MapEntity[]>(
              getGetMapEntitiesQueryKey({}),
              (prev) => {
                if (!prev) return prev;
                const updated = prev.map((e) =>
                  e.entityId === event.entityId
                    ? {
                        ...e,
                        latitude: event.latitude,
                        longitude: event.longitude,
                        lastSeenAt: event.frameTimestamp,
                      }
                    : e
                );
                return updated;
              }
            );
            break;
          }

          case "entity_new":
            queryClient.invalidateQueries({ queryKey: getGetDashboardStatsQueryKey() });
            queryClient.invalidateQueries({ queryKey: getGetEntityCountsQueryKey() });
            break;

          case "video_progress":
          case "video_complete":
          case "video_failed":
            queryClient.invalidateQueries({ queryKey: getListVideosQueryKey() });
            if (event.type !== "video_progress") {
              queryClient.invalidateQueries({ queryKey: getGetDashboardStatsQueryKey() });
              queryClient.invalidateQueries({ queryKey: getGetEntityCountsQueryKey() });
              queryClient.invalidateQueries({ queryKey: getGetMapEntitiesQueryKey({}) });
            }
            break;
        }
      };

      ws.onclose = () => {
        setStatus("disconnected");
        if (!dead) reconnectTimer = setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();
    return () => {
      dead = true;
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [queryClient]);

  return { status };
}
