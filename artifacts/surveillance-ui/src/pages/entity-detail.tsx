import { useParams, Link } from "wouter";
import {
  useGetEntity, getGetEntityQueryKey,
  useGetEntityTracks, getGetEntityTracksQueryKey,
  useGetEntitySightings, getGetEntitySightingsQueryKey,
  useUpdateEntity,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EntityIcon } from "@/components/EntityIcon";
import { ArrowLeft, Camera, MapPin, Clock, Activity, Edit2, Check, X } from "lucide-react";

export default function EntityDetail() {
  const { id } = useParams<{ id: string }>();
  const entityId = Number(id);
  const queryClient = useQueryClient();

  const [editingLabel, setEditingLabel] = useState(false);
  const [labelInput, setLabelInput] = useState("");

  const { data: entity, isLoading } = useGetEntity(entityId, {
    query: { enabled: !!entityId, queryKey: getGetEntityQueryKey(entityId) },
  });
  const { data: tracks } = useGetEntityTracks(entityId, {
    query: { enabled: !!entityId, queryKey: getGetEntityTracksQueryKey(entityId) },
  });
  const { data: sightings } = useGetEntitySightings(entityId, {
    query: { enabled: !!entityId, queryKey: getGetEntitySightingsQueryKey(entityId) },
  });
  const updateEntity = useUpdateEntity();

  const handleSaveLabel = () => {
    updateEntity.mutate(
      { id: entityId, data: { label: labelInput } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetEntityQueryKey(entityId) });
          setEditingLabel(false);
        },
      }
    );
  };

  if (isLoading) {
    return (
      <div className="p-8 text-muted-foreground font-mono text-sm">Loading entity data...</div>
    );
  }

  if (!entity) {
    return (
      <div className="p-8">
        <p className="text-muted-foreground font-mono">Entity not found</p>
        <Link href="/entities">
          <Button variant="ghost" size="sm" className="mt-4 font-mono">Back to Entities</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4 border-b border-border pb-4">
        <Link href="/entities">
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>

        <EntityIcon type={entity.type} className="w-6 h-6 text-primary" />

        <div className="flex-1">
          {editingLabel ? (
            <div className="flex items-center gap-2">
              <Input
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                className="h-8 font-mono text-sm max-w-xs bg-card border-primary/30"
                autoFocus
              />
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={handleSaveLabel}>
                <Check className="w-4 h-4 text-primary" />
              </Button>
              <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditingLabel(false)}>
                <X className="w-4 h-4 text-muted-foreground" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-mono font-bold text-foreground">
                {entity.label || <span className="text-muted-foreground italic">Unnamed Entity</span>}
              </h1>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6"
                onClick={() => {
                  setLabelInput(entity.label ?? "");
                  setEditingLabel(true);
                }}
              >
                <Edit2 className="w-3 h-3 text-muted-foreground" />
              </Button>
            </div>
          )}
          <div className="flex items-center gap-2 mt-1">
            <Badge variant="outline" className="font-mono text-xs border-primary/30 text-primary uppercase">
              {entity.type}
            </Badge>
            <span className="text-xs text-muted-foreground font-mono">ID: {entity.reidId}</span>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Cameras", value: entity.cameraCount, icon: Camera },
          { label: "Detections", value: entity.detectionCount, icon: Activity },
          { label: "Track Points", value: tracks?.length ?? 0, icon: MapPin },
          { label: "Sightings", value: sightings?.length ?? 0, icon: Clock },
        ].map((stat) => (
          <Card key={stat.label} className="bg-card/50 border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-muted-foreground font-mono uppercase">{stat.label}</span>
                <stat.icon className="w-3.5 h-3.5 text-primary" />
              </div>
              <div className="text-2xl font-mono font-bold text-foreground">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Timeline / Sightings */}
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-3">
            <CardTitle className="font-mono text-sm uppercase text-primary tracking-widest">
              Cross-Camera Timeline
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-0 max-h-80 overflow-y-auto">
            {!sightings || sightings.length === 0 ? (
              <p className="text-muted-foreground text-sm font-mono">No sightings recorded</p>
            ) : (
              <div className="relative">
                <div className="absolute left-4 top-0 bottom-0 w-px bg-border" />
                {sightings.map((s, i) => (
                  <div key={i} className="relative flex items-start gap-4 pb-4 pl-10">
                    <div className="absolute left-3 top-1.5 w-2.5 h-2.5 rounded-full bg-primary border-2 border-background" />
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-sm text-foreground">{s.cameraName}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {new Date(s.timestamp).toLocaleString()}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground/70">
                        Confidence: {Math.round((s.confidence ?? 0) * 100)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Track History */}
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-3">
            <CardTitle className="font-mono text-sm uppercase text-primary tracking-widest">
              Movement Track
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-80 overflow-y-auto">
            {!tracks || tracks.length === 0 ? (
              <p className="text-muted-foreground text-sm font-mono">No track data available</p>
            ) : (
              <div className="space-y-2">
                {tracks.map((point, i) => (
                  <div key={i} className="flex items-center gap-3 text-xs font-mono border-b border-border/50 pb-2">
                    <span className="text-muted-foreground/60 w-5 text-right">{i + 1}</span>
                    <div className="flex-1">
                      <span className="text-foreground">
                        {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
                      </span>
                    </div>
                    <div className="text-right">
                      <div className="text-muted-foreground">{point.cameraName}</div>
                      <div className="text-muted-foreground/60">
                        {new Date(point.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Metadata */}
      <Card className="bg-card/50 border-border">
        <CardHeader className="pb-3">
          <CardTitle className="font-mono text-sm uppercase text-primary tracking-widest">
            Entity Record
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
            {[
              { label: "First Seen", value: new Date(entity.firstSeenAt).toLocaleString() },
              { label: "Last Seen", value: new Date(entity.lastSeenAt).toLocaleString() },
              { label: "Entity Type", value: entity.type.toUpperCase() },
              { label: "Re-ID Hash", value: entity.reidId.slice(0, 16) + "..." },
            ].map((item) => (
              <div key={item.label}>
                <div className="text-muted-foreground/60 uppercase tracking-wider mb-1">{item.label}</div>
                <div className="text-foreground">{item.value}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
