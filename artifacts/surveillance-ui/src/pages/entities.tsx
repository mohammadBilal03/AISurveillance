import { useState } from "react";
import { useListEntities, getListEntitiesQueryKey } from "@workspace/api-client-react";
import type { ListEntitiesType } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EntityIcon } from "@/components/EntityIcon";
import { ConfidenceBar } from "@/components/ConfidenceBar";
import { Link } from "wouter";
import { Search, ChevronRight, Camera, Activity } from "lucide-react";

const TYPE_FILTERS = ["all", "person", "vehicle", "object"] as const;

export default function Entities() {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const params = {
    ...(search ? { query: search } : {}),
    ...(typeFilter !== "all" ? { type: typeFilter as ListEntitiesType } : {}),
    limit: 100,
  };

  const { data: entities, isLoading } = useListEntities(params, {
    query: { queryKey: getListEntitiesQueryKey(params) },
  });

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <h1 className="text-3xl font-mono text-primary font-bold uppercase tracking-widest">
          Entity Search
        </h1>
        <Badge variant="outline" className="font-mono text-muted-foreground border-primary/30">
          {entities?.length ?? 0} results
        </Badge>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by label..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 font-mono text-sm bg-card border-border"
          />
        </div>
        <div className="flex gap-2">
          {TYPE_FILTERS.map((t) => (
            <Button
              key={t}
              variant={typeFilter === t ? "default" : "outline"}
              size="sm"
              onClick={() => setTypeFilter(t)}
              className="font-mono uppercase text-xs tracking-wider px-3"
            >
              {t}
            </Button>
          ))}
        </div>
      </div>

      {/* Entity Grid */}
      {isLoading ? (
        <div className="text-center py-16 text-muted-foreground font-mono text-sm">
          Scanning database...
        </div>
      ) : entities?.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground font-mono text-sm">
          No entities found
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {entities?.map((entity) => (
            <Link key={entity.id} href={`/entities/${entity.id}`}>
              <div className="group border border-border bg-card/50 hover:border-primary/40 hover:bg-card transition-all rounded-sm p-4 cursor-pointer space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <EntityIcon type={entity.type} className="w-5 h-5 text-primary" />
                    <div>
                      <div className="font-mono text-sm font-semibold text-foreground">
                        {entity.label || <span className="text-muted-foreground italic">Unnamed</span>}
                      </div>
                      <div className="text-xs font-mono text-muted-foreground uppercase tracking-widest">
                        {entity.type}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>

                <div className="space-y-1.5 text-xs font-mono text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Camera className="w-3 h-3" />
                    <span>{entity.cameraCount} camera{entity.cameraCount !== 1 ? "s" : ""}</span>
                    <span className="text-border mx-1">·</span>
                    <Activity className="w-3 h-3" />
                    <span>{entity.detectionCount} detections</span>
                  </div>
                  <div className="text-muted-foreground/70">
                    Last: {new Date(entity.lastSeenAt).toLocaleString()}
                  </div>
                </div>

                <div className="pt-1">
                  <div className="text-xs font-mono text-muted-foreground/70 truncate">
                    ID: {entity.reidId}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
