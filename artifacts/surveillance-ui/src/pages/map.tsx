import { useEffect, useRef, useState } from "react";
import {
  useGetMapEntities, useGetMapCameras, useGetMapTracks,
  getGetMapEntitiesQueryKey, getGetMapCamerasQueryKey, getGetMapTracksQueryKey,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { User, Car, Package, Camera, Layers } from "lucide-react";
import { useRealtime, type WsEvent } from "@/hooks/useRealtime";

const ENTITY_COLORS: Record<string, string> = {
  person: "#ef4444",
  vehicle: "#3b82f6",
  object: "#22c55e",
};

export default function MapPage() {
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);
  const [showTracks, setShowTracks] = useState(false);
  const [liveCount, setLiveCount] = useState(0);

  const mapRef = useRef<any>(null);
  const mapDivRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const markersRef = useRef<Map<number, any>>(new Map());
  const tracksRef = useRef<any[]>([]);
  const cameraMarkersRef = useRef<any[]>([]);

  const { data: entities } = useGetMapEntities(
    typeFilter ? { type: typeFilter } : {},
    { query: { queryKey: getGetMapEntitiesQueryKey(typeFilter ? { type: typeFilter } : {}) } }
  );
  const { data: cameras } = useGetMapCameras({ query: { queryKey: getGetMapCamerasQueryKey() } });
  const { data: tracks } = useGetMapTracks(
    {},
    { query: { queryKey: getGetMapTracksQueryKey({}), enabled: showTracks } }
  );

  // Live detection handler — animate marker when a detection arrives
  const handleEvent = (event: WsEvent) => {
    if (event.type !== "detection") return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    setLiveCount((n) => n + 1);

    const existing = markersRef.current.get(event.entityId);
    if (existing) {
      existing.setLatLng([event.latitude, event.longitude]);
      // Brief glow pulse
      const el = existing.getElement() as HTMLElement | undefined;
      if (el) {
        el.style.transform = (el.style.transform || "") + " scale(1.8)";
        el.style.transition = "transform 0.2s ease-out";
        setTimeout(() => {
          el.style.transform = el.style.transform.replace(" scale(1.8)", "");
        }, 250);
      }
    }
  };

  const { status: wsStatus } = useRealtime(handleEvent);

  // Initialize map once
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

  // Sync entity markers from fetched data
  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || !entities) return;

    // Remove markers for entities no longer in the list
    const newIds = new Set(entities.map((e) => e.entityId));
    for (const [id, marker] of markersRef.current) {
      if (!newIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    // Add or update markers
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

  // Camera markers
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

  // Track polylines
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
