export function ConfidenceBar({ confidence }: { confidence: number }) {
  const percent = confidence <= 1 ? confidence * 100 : confidence;

  let color = "#00d4ff";
  if (percent < 50) color = "#ef4444";
  else if (percent < 80) color = "#f59e0b";
  else color = "#10b981";

  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${percent}%`, background: color }}
        />
      </div>
      <span className="text-xs font-mono w-12 text-right">{percent.toFixed(1)}%</span>
    </div>
  );
}
