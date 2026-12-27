import type { ChartTooltipContent } from '@tanstack/charts';

type ChartTooltipCardProps = {
  content: ChartTooltipContent;
  /** A muted line under the title. */
  summary?: string;
};

export const ChartTooltipCard = ({
  content: { title, rows },
  summary,
}: ChartTooltipCardProps) => (
  <div className="grid min-w-32 items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs text-foreground shadow-xl">
    <div className="font-medium">
      <div>{title}</div>
      {summary ? (
        <div className="font-normal text-muted-foreground">{summary}</div>
      ) : null}
    </div>
    <div className="grid gap-1.5">
      {rows.map(({ label, value, color }) => (
        <div key={label} className="flex items-center gap-2">
          <div
            className="size-2.5 shrink-0 rounded-[2px]"
            style={{ backgroundColor: color }}
          />
          <div className="flex flex-1 items-center justify-between gap-3 leading-none">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-mono font-medium tabular-nums">{value}</span>
          </div>
        </div>
      ))}
    </div>
  </div>
);
