import { Progress } from "@/components/ui/progress";

export function ConfidenceBar({ confidence }: { confidence: number }) {
  // confidence is likely 0-1 or 0-100. Let's assume 0-1 and scale.
  const percent = confidence <= 1 ? confidence * 100 : confidence;
  
  let color = "bg-primary";
  if (percent < 50) color = "bg-destructive";
  else if (percent < 80) color = "bg-amber-500";
  else color = "bg-emerald-500";

  return (
    <div className="flex items-center gap-2">
      <Progress value={percent} className="h-2 w-full" indicatorClassName={color} />
      <span className="text-xs font-mono w-12 text-right">{percent.toFixed(1)}%</span>
    </div>
  );
}
