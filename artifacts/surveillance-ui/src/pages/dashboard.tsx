import {
  useGetDashboardStats, getGetDashboardStatsQueryKey,
  useGetActivityFeed, getGetActivityFeedQueryKey,
  useGetEntityCounts, getGetEntityCountsQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EntityIcon } from "@/components/EntityIcon";
import { Camera, Video, Users, Activity, AlertTriangle, Radio, Clock } from "lucide-react";
import { useRealtime } from "@/hooks/useRealtime";

function StatCard({
  label, value, sub, icon: Icon, accent = false,
}: {
  label: string; value: number | string; sub?: string; icon: React.ElementType; accent?: boolean;
}) {
  return (
    <Card className={`border ${accent ? "border-amber-500/30 bg-amber-500/5" : "border-border bg-card/50"}`}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <span className={`text-xs font-mono uppercase tracking-widest ${accent ? "text-amber-500" : "text-muted-foreground"}`}>
            {label}
          </span>
          <Icon className={`w-4 h-4 ${accent ? "text-amber-500" : "text-primary"}`} />
        </div>
        <div className={`text-3xl font-mono font-bold ${accent ? "text-amber-400" : "text-foreground"}`}>
          {value}
        </div>
        {sub && (
          <div className="text-xs font-mono text-muted-foreground/70 mt-1">{sub}</div>
        )}
      </CardContent>
    </Card>
  );
}

function WsIndicator({ status }: { status: "connecting" | "connected" | "disconnected" }) {
  const colors: Record<string, string> = {
    connected: "bg-green-400",
    connecting: "bg-amber-400",
    disconnected: "bg-red-500",
  };
  const labels: Record<string, string> = {
    connected: "Live",
    connecting: "Connecting…",
    disconnected: "Disconnected",
  };
  return (
    <div className={`flex items-center gap-2 text-xs font-mono ${status === "connected" ? "text-green-400" : status === "connecting" ? "text-amber-400" : "text-red-400"}`}>
      <div className={`w-2 h-2 rounded-full ${colors[status]} ${status === "connected" ? "animate-pulse" : ""}`} />
      {labels[status]}
    </div>
  );
}

export default function Dashboard() {
  const { status: wsStatus } = useRealtime();

  const { data: stats, isLoading: statsLoading } = useGetDashboardStats({
    query: { queryKey: getGetDashboardStatsQueryKey() },
  });
  const { data: activity } = useGetActivityFeed(
    { limit: 15 },
    { query: { queryKey: getGetActivityFeedQueryKey({ limit: 15 }) } }
  );
  const { data: counts } = useGetEntityCounts({
    query: { queryKey: getGetEntityCountsQueryKey() },
  });

  if (statsLoading) {
    return (
      <div className="p-8 flex items-center gap-3 text-muted-foreground font-mono text-sm">
        <Radio className="w-4 h-4 animate-pulse text-primary" />
        Initializing ops center...
      </div>
    );
  }

  return (
    <div className="p-8 space-y-6 overflow-auto">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <h1 className="text-3xl font-mono text-primary font-bold uppercase tracking-widest">
          Command Center
        </h1>
        <WsIndicator status={wsStatus} />
      </div>

      {/* Primary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Active Cameras"
          value={`${stats?.activeCameras ?? 0} / ${stats?.totalCameras ?? 0}`}
          sub={`${(stats?.totalCameras ?? 0) - (stats?.activeCameras ?? 0)} offline`}
          icon={Camera}
        />
        <StatCard
          label="Tracked Entities"
          value={stats?.totalEntities ?? 0}
          sub={`${stats?.personCount ?? 0}P · ${stats?.vehicleCount ?? 0}V · ${stats?.objectCount ?? 0}O`}
          icon={Users}
        />
        <StatCard
          label="Total Detections"
          value={(stats?.totalDetections ?? 0).toLocaleString()}
          sub={`${stats?.recentDetections ?? 0} in last 24h`}
          icon={Activity}
        />
        <StatCard
          label="Processing Queue"
          value={stats?.processingQueue ?? 0}
          sub={`${stats?.processedVideos ?? 0} of ${stats?.totalVideos ?? 0} complete`}
          icon={AlertTriangle}
          accent={(stats?.processingQueue ?? 0) > 0}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Activity Feed */}
        <Card className="lg:col-span-2 bg-card/50 border-border">
          <CardHeader className="pb-3 border-b border-border/50">
            <CardTitle className="font-mono text-sm uppercase text-primary tracking-widest flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              Live Activity Feed
              {wsStatus === "connected" && (
                <span className="ml-auto text-[10px] font-mono text-green-400/70 uppercase tracking-widest">
                  ● real-time
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 max-h-96 overflow-y-auto">
            {!activity || activity.length === 0 ? (
              <div className="p-6 text-center text-muted-foreground font-mono text-sm">
                No recent activity
              </div>
            ) : (
              <div className="divide-y divide-border/30">
                {activity.map((item, idx) => (
                  <div
                    key={`${item.id}-${idx}`}
                    className="flex items-start gap-3 px-5 py-3 hover:bg-muted/20 transition-colors first:bg-primary/5"
                  >
                    <div className="mt-0.5">
                      <EntityIcon
                        type={item.entityType ?? ""}
                        className="w-3.5 h-3.5 text-primary"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-mono text-foreground leading-relaxed">{item.message}</p>
                    </div>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground/60 font-mono flex-shrink-0">
                      <Clock className="w-3 h-3" />
                      {new Date(item.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Entity Breakdown */}
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-3 border-b border-border/50">
            <CardTitle className="font-mono text-sm uppercase text-primary tracking-widest">
              Entity Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            {counts?.byType?.length === 0 ? (
              <div className="text-muted-foreground font-mono text-sm">No entities yet</div>
            ) : (
              <>
                {counts?.byType?.map((item) => {
                  const total = counts.byType.reduce((s, t) => s + t.count, 0);
                  const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
                  const colors: Record<string, string> = {
                    person: "bg-red-500",
                    vehicle: "bg-blue-500",
                    object: "bg-green-500",
                  };
                  return (
                    <div key={item.type} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <div className="flex items-center gap-2">
                          <EntityIcon type={item.type} className="w-3.5 h-3.5 text-muted-foreground" />
                          <span className="uppercase text-foreground">{item.type}</span>
                        </div>
                        <span className="text-muted-foreground">{item.count} <span className="text-muted-foreground/50">({pct}%)</span></span>
                      </div>
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full ${colors[item.type] ?? "bg-primary"} transition-all duration-500`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}

                {/* Detection trend by hour */}
                {counts?.byHour && counts.byHour.length > 0 && (
                  <div className="pt-3 border-t border-border/50">
                    <div className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-3">
                      Detections / Hour (24h)
                    </div>
                    <div className="flex items-end gap-1 h-16">
                      {counts.byHour.map((h, i) => {
                        const max = Math.max(...counts.byHour.map((x) => x.count), 1);
                        const heightPct = (h.count / max) * 100;
                        return (
                          <div
                            key={i}
                            className="flex-1 bg-primary/40 rounded-sm hover:bg-primary/60 transition-colors"
                            style={{ height: `${Math.max(heightPct, 4)}%` }}
                            title={`${new Date(h.hour).getHours()}:00 — ${h.count} detections`}
                          />
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-[10px] font-mono text-muted-foreground/50 mt-1">
                      <span>{counts.byHour[0] ? new Date(counts.byHour[0].hour).getHours() + ":00" : ""}</span>
                      <span>Now</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
