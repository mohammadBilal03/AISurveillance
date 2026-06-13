import { useEffect, useRef, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useGetMapEntities, useGetMapCameras, useGetMapTracks,
  getGetMapEntitiesQueryKey, getGetMapCamerasQueryKey, getGetMapTracksQueryKey,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { User, Car, Package, Layers, Flame } from "lucide-react";
import { useRealtime, type WsEvent } from "@/hooks/useRealtime";

const ENTITY_COLORS: Record<string, string> = {
  person: "#ef4444",
  vehicle: "#3b82f6",
  object: "#22c55e",
};

const CELL_SIZE = 0.002; // ~200m grid squares

function cellKey(lat: number, lng: number): string {
  const r = Math.floor(lat / CELL_SIZE);
  const c = Math.floor(lng / CELL_SIZE);
  return `${r},${c}`;
}

function cellBounds(key: string): [[number, number], [number, number]] {
  const [r, c] = key.split(",").map(Number);
  return [
    [r * CELL_SIZE, c * CELL_SIZE],
    [(r + 1) * CELL_SIZE, (c + 1) * CELL_SIZE],
  ];
}

function heatFillColor(count: number, maxCount: number): string {
  const t = Math.min(count / Math.max(maxCount, 1), 1);
  if (t < 0.25) return `rgba(255,200,0,${(0.15 + t * 0.5).toFixed(2)})`;
  if (t < 0.55) return `rgba(255,120,0,${(0.3 + t * 0.4).toFixed(2)})`;
  if (t < 0.80) return `rgba(255,50,0,${(0.4 + t * 0.35).toFixed(2)})`;
  return `rgba(220,0,0,${(0.55 + t * 0.35).toFixed(2)})`;
}

type HeatPoint = { lat: number; lng: number };

export default function MapPage() {
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);
  const [showTracks, setShowTracks] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [liveCount, setLiveCount] = useState(0);

  const mapRef = useRef<any>(null);
  const mapDivRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const markersRef = useRef<Map<number, any>>(new Map());
  const tracksRef = useRef<any[]>([]);
  const cameraMarkersRef = useRef<any[]>([]);

  // heatmap grid: cellKey → { count, rect }
  const heatGridRef = useRef<Map<string, { count: number; rect: any }>>(new Map());
  const heatPaneRef = useRef<boolean>(false);

  // --- Heatmap data fetch ---
  const { data: heatPoints } = useQuery<HeatPoint[]>({
    queryKey: ["map-heatmap", typeFilter],
    queryFn: async () => {
      const url = typeFilter ? `/api/map/heatmap?type=${typeFilter}` : `/api/map/heatmap`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("heatmap fetch failed");
      return res.json() as Promise<HeatPoint[]>;
    },
    enabled: showHeatmap,
    staleTime: 30_000,
  });

  // --- Entity data ---
  const { data: entities } = useGetMapEntities(
    typeFilter ? { type: typeFilter } : {},
    { query: { queryKey: getGetMapEntitiesQueryKey(typeFilter ? { type: typeFilter } : {}) } }
  );
  const { data: cameras } = useGetMapCameras({ query: { queryKey: getGetMapCamerasQueryKey() } });
  const { data: tracks } = useGetMapTracks(
    {},
    { query: { queryKey: getGetMapTracksQueryKey({}), enabled: showTracks } }
  );

  // --- Helpers ---
  const ensureHeatPane = useCallback((L: any, map: any) => {
    if (!heatPaneRef.current) {
      map.createPane("heatmap");
      map.getPane("heatmap").style.zIndex = "350";
      map.getPane("heatmap").style.pointerEvents = "none";
      heatPaneRef.current = true;
    }
  }, []);

  const updateCell = useCallback((key: string, count: number, maxCount: number) => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    const fill = heatFillColor(count, maxCount);
    const existing = heatGridRef.current.get(key);
    if (existing) {
      existing.rect.setStyle({ fillColor: fill, fillOpacity: 1, color: "transparent" });
    } else {
      ensureHeatPane(L, map);
      const bounds = cellBounds(key);
      const rect = L.rectangle(bounds, {
        color: "transparent",
        weight: 0,
        fillColor: fill,
        fillOpacity: 1,
        pane: "heatmap",
        interactive: false,
      }).addTo(map);
      heatGridRef.current.set(key, { count, rect });
    }
  }, [ensureHeatPane]);

  const clearHeatmap = useCallback(() => {
    for (const { rect } of heatGridRef.current.values()) {
      rect.remove();
    }
    heatGridRef.current.clear();
  }, []);

  // --- Live detection handler ---
  const handleEvent = useCallback((event: WsEvent) => {
    if (event.type !== "detection") return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    setLiveCount((n) => n + 1);

    // Animate entity marker
    const existing = markersRef.current.get(event.entityId);
    if (existing) {
      existing.setLatLng([event.latitude, event.longitude]);
      const el = existing.getElement() as HTMLElement | undefined;
      if (el) {
        el.style.transform = (el.style.transform || "") + " scale(1.8)";
        el.style.transition = "transform 0.2s ease-out";
        setTimeout(() => {
          el.style.transform = el.style.transform.replace(" scale(1.8)", "");
        }, 250);
      }
    }

    // Increment heatmap cell in real-time
    if (showHeatmap) {
      const key = cellKey(event.latitude, event.longitude);
      const entry = heatGridRef.current.get(key);
      const newCount = (entry?.count ?? 0) + 1;

      // compute current max
      let maxCount = 1;
      for (const cell of heatGridRef.current.values()) maxCount = Math.max(maxCount, cell.count);
      maxCount = Math.max(maxCount, newCount);

      if (entry) {
        entry.count = newCount;
        updateCell(key, newCount, maxCount);
      } else {
        heatGridRef.current.set(key, { count: newCount, rect: null });
        updateCell(key, newCount, maxCount);
      }
    }
  }, [showHeatmap, updateCell]);

  const { status: wsStatus } = useRealtime(handleEvent);

  // --- Initialize map once ---
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return;

    import("leaflet").then((L) => {
      import("leaflet/dist/leaflet.css");
      leafletRef.current = L;

      L.Icon.Default.mergeOptions({
        iconRetinaUrl: new URL("leaflet/dist/images/marker-icon-2x.png", import.meta.url).href,
        iconUrl: new URL("leaflet/dist/images/marker-icon.png", import.meta.url).href,
        shadowUrl: new URL("leaflet/dist/images/marker-shadow.png", import.meta.url).href,
      });

      const map = L.map(mapDivRef.current!, {
        center: [40.7128, -74.006],
        zoom: 13,
        zoomControl: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      mapRef.current = map;
    });

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // --- Render / clear heatmap when toggle or data changes ---
  useEffect(() => {
    if (!showHeatmap) {
      clearHeatmap();
      return;
    }
    if (!heatPoints || heatPoints.length === 0) return;

    // Build grid counts
    const counts = new Map<string, number>();
    for (const pt of heatPoints) {
      const key = cellKey(pt.lat, pt.lng);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const maxCount = Math.max(...counts.values(), 1);

    // Remove old cells and re-draw
    clearHeatmap();
    for (const [key, count] of counts) {
      updateCell(key, count, maxCount);
      // updateCell creates the rect but sets count via heatGridRef only if it's new
      const existing = heatGridRef.current.get(key);
      if (existing) existing.count = count;
    }
  }, [showHeatmap, heatPoints, clearHeatmap, updateCell]);

  // --- Sync entity markers ---
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || !entities) return;

    const newIds = new Set(entities.map((e) => e.entityId));
    for (const [id, marker] of markersRef.current) {
      if (!newIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    entities.forEach((entity) => {
      const color = ENTITY_COLORS[entity.type] ?? "#ffffff";
      const iconHtml = `<div style="
        width:14px;height:14px;
        background:${color};
        border:2px solid rgba(255,255,255,0.8);
        border-radius:50%;
        box-shadow:0 0 8px ${color};
        transition:transform 0.2s ease-out;
      "></div>`;

      const existing = markersRef.current.get(entity.entityId);
      if (existing) {
        existing.setLatLng([entity.latitude, entity.longitude]);
        existing.getPopup()?.setContent(popupHtml(entity));
      } else {
        const icon = L.divIcon({ className: "", html: iconHtml, iconSize: [14, 14], iconAnchor: [7, 7] });
        const marker = L.marker([entity.latitude, entity.longitude], { icon })
          .addTo(map)
          .bindPopup(popupHtml(entity));
        markersRef.current.set(entity.entityId, marker);
      }
    });
  }, [entities]);

  // --- Camera markers ---
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || !cameras) return;

    cameraMarkersRef.current.forEach((m) => m.remove());
    cameraMarkersRef.current = [];

    cameras.forEach((cam) => {
      const statusColor = cam.status === "active" ? "#22c55e" : cam.status === "error" ? "#ef4444" : "#64748b";
      const icon = L.divIcon({
        className: "",
        html: `<div style="
          width:18px;height:18px;
          background:${statusColor};
          border:2px solid rgba(255,255,255,0.7);
          border-radius:3px;
          display:flex;align-items:center;justify-content:center;
          font-size:10px;
          box-shadow:0 0 6px ${statusColor};
        ">&#128247;</div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const marker = L.marker([cam.latitude, cam.longitude], { icon })
        .addTo(map)
        .bindPopup(`
          <div style="font-family:monospace;font-size:12px;color:#111">
            <strong>${cam.name}</strong><br/>
            Status: ${cam.status}<br/>
            Active entities: ${cam.activeEntities}
          </div>
        `);

      cameraMarkersRef.current.push(marker);
    });
  }, [cameras]);

  // --- Track polylines ---
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;

    tracksRef.current.forEach((t) => t.remove());
    tracksRef.current = [];

    if (!showTracks || !tracks) return;

    tracks.forEach((track) => {
      const color = ENTITY_COLORS[track.type] ?? "#fff";
      const latlngs = track.points.map((p: any) => [p.latitude, p.longitude]);
      if (latlngs.length > 1) {
        const polyline = L.polyline(latlngs, {
          color,
          weight: 2,
          opacity: 0.7,
          dashArray: "4 4",
        }).addTo(map);
        tracksRef.current.push(polyline);
      }
    });
  }, [tracks, showTracks]);

  return (
    <div className="flex flex-col h-screen">
      {/* Toolbar */}
      <div className="flex items-center gap-3 px-6 py-3 border-b border-border bg-card/80 backdrop-blur-sm flex-shrink-0 flex-wrap">
        <span className="font-mono text-primary text-sm font-bold uppercase tracking-widest">Live Map</span>
        <div className="h-4 w-px bg-border" />
        <span className="text-xs text-muted-foreground font-mono uppercase">Filter:</span>
        {["", "person", "vehicle", "object"].map((t) => (
          <Button
            key={t}
            variant={typeFilter === (t || undefined) ? "default" : "outline"}
            size="sm"
            className="h-7 text-xs font-mono uppercase px-3"
            onClick={() => setTypeFilter(t || undefined)}
          >
            {t === "" && <Layers className="w-3 h-3 mr-1" />}
            {t === "person" && <User className="w-3 h-3 mr-1" />}
            {t === "vehicle" && <Car className="w-3 h-3 mr-1" />}
            {t === "object" && <Package className="w-3 h-3 mr-1" />}
            {t === "" ? "All" : t}
          </Button>
        ))}
        <div className="h-4 w-px bg-border" />
        <Button
          variant={showTracks ? "default" : "outline"}
          size="sm"
          className="h-7 text-xs font-mono uppercase px-3"
          onClick={() => setShowTracks(!showTracks)}
        >
          {showTracks ? "Hide" : "Show"} Tracks
        </Button>
        <Button
          variant={showHeatmap ? "default" : "outline"}
          size="sm"
          className={`h-7 text-xs font-mono uppercase px-3 ${showHeatmap ? "bg-amber-500/80 border-amber-400 hover:bg-amber-500 text-black" : ""}`}
          onClick={() => setShowHeatmap((v) => !v)}
        >
          <Flame className="w-3 h-3 mr-1" />
          {showHeatmap ? "Hide" : "Show"} Heat
        </Button>

        {/* Live WS indicator */}
        <div className="h-4 w-px bg-border" />
        <div className={`flex items-center gap-1.5 text-xs font-mono ${wsStatus === "connected" ? "text-green-400" : wsStatus === "connecting" ? "text-amber-400" : "text-red-400"}`}>
          <div className={`w-2 h-2 rounded-full ${wsStatus === "connected" ? "bg-green-400 animate-pulse" : wsStatus === "connecting" ? "bg-amber-400" : "bg-red-500"}`} />
          {wsStatus === "connected" ? `Live · ${liveCount} events` : wsStatus === "connecting" ? "Connecting…" : "Offline"}
        </div>

        <div className="ml-auto flex items-center gap-3">
          {[["person", "#ef4444"], ["vehicle", "#3b82f6"], ["object", "#22c55e"]].map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 4px ${color}` }} />
              <span className="text-xs text-muted-foreground font-mono capitalize">{type}</span>
            </div>
          ))}
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-sm bg-green-500" style={{ boxShadow: "0 0 4px #22c55e" }} />
            <span className="text-xs text-muted-foreground font-mono">Camera</span>
          </div>
          {showHeatmap && (
            <div className="flex items-center gap-1 text-xs font-mono text-muted-foreground ml-1">
              <div className="flex gap-0.5 items-center">
                {["rgba(255,200,0,0.5)", "rgba(255,120,0,0.6)", "rgba(255,50,0,0.7)", "rgba(220,0,0,0.85)"].map((c, i) => (
                  <div key={i} className="w-3 h-3 rounded-sm" style={{ background: c }} />
                ))}
              </div>
              <span className="ml-1">low → high</span>
            </div>
          )}
        </div>
      </div>

      {/* Map */}
      <div ref={mapDivRef} className="flex-1" style={{ minHeight: 0 }} />
    </div>
  );
}

function popupHtml(entity: { entityId: number; label?: string | null; type: string; lastSeenAt: string }) {
  return `
    <div style="font-family:monospace;font-size:12px;color:#111">
      <strong>${entity.label || `Entity #${entity.entityId}`}</strong><br/>
      Type: ${entity.type}<br/>
      Last seen: ${new Date(entity.lastSeenAt).toLocaleTimeString()}
    </div>
  `;
}
