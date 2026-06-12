import { Badge } from "@/components/ui/badge";

export function StatusBadge({ status }: { status: string }) {
  let colorClass = "bg-muted text-muted-foreground";
  switch (status.toLowerCase()) {
    case "active":
      colorClass = "bg-emerald-500/20 text-emerald-500 hover:bg-emerald-500/30 border-emerald-500/50";
      break;
    case "inactive":
      colorClass = "bg-slate-500/20 text-slate-400 hover:bg-slate-500/30 border-slate-500/50";
      break;
    case "error":
    case "failed":
      colorClass = "bg-destructive/20 text-destructive-foreground hover:bg-destructive/30 border-destructive/50";
      break;
    case "processing":
    case "pending":
      colorClass = "bg-amber-500/20 text-amber-500 hover:bg-amber-500/30 border-amber-500/50";
      break;
    case "completed":
      colorClass = "bg-teal-500/20 text-teal-400 hover:bg-teal-500/30 border-teal-500/50";
      break;
  }

  return (
    <Badge variant="outline" className={`font-mono uppercase text-[10px] tracking-wider ${colorClass}`}>
      {status}
    </Badge>
  );
}
