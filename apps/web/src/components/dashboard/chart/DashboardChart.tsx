import { Chart } from '@tanstack/charts/react/tooltip';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ploutizo/ui/components/table';
import { cn } from '@ploutizo/ui/lib/utils';
import type { ChartAxisLabel } from '@/components/dashboard/chart/chartAxis';
import { ChartTooltipCard } from '@/components/dashboard/chart/ChartTooltipCard';
import type { ChartSvgRenderer, ChartValue } from '@tanstack/charts';
import type { ChartDefinition } from '@tanstack/charts/react';
import type { ReactNode } from 'react';

export type ChartLegendItem = { label: string; colour: string };

type DashboardChartProps<
  TDatum,
  TXValue extends ChartValue,
  TYValue extends ChartValue,
> = {
  /** Needs `margin: 0` and `guides: false`: this component draws the axis labels. */
  definition: ChartDefinition<TDatum, TXValue, TYValue>;
  renderSvg: ChartSvgRenderer;
  label: string;
  xLabels: ChartAxisLabel[];
  /** The y-axis column. Its width is the space the labels take beside the plot. */
  yAxis: ReactNode;
  /** Empty when there is only one series to show. */
  legend: ChartLegendItem[];
  tooltipSummary?: (datum: TDatum) => string;
  /** The same figures as a table, for screen readers. */
  table: { columns: string[]; rows: { key: string; cells: string[] }[] };
};

/**
 * A chart the server draws in full. Its axis labels are HTML placed by percentage, so text keeps its size while
 * the plot follows the card, and nothing moves when the browser takes over.
 */
export const DashboardChart = <
  TDatum,
  TXValue extends ChartValue,
  TYValue extends ChartValue,
>({
  definition,
  renderSvg,
  label,
  xLabels,
  yAxis,
  legend,
  tooltipSummary,
  table,
}: DashboardChartProps<TDatum, TXValue, TYValue>) => {
  return (
    <div
      data-slot="chart"
      className="@container flex h-full min-h-56 w-full flex-col pt-2 text-xs"
    >
      <div className="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] gap-x-3 px-2 text-muted-foreground">
        <div aria-hidden className="relative">
          {yAxis}
        </div>
        <div className="relative">
          <Chart
            definition={definition}
            renderSvg={renderSvg}
            ariaLabel={`${label}, as a chart`}
            ariaDescription="Use the arrow keys to read each value."
            className="[&_line]:[vector-effect:non-scaling-stroke] [&_svg]:rounded-sm [&_svg]:outline-offset-4 [&_svg]:outline-ring [&_svg:not(:focus-visible)]:outline-none"
            style={{ position: 'absolute', inset: 0, height: 'auto' }}
            renderTooltipBody={({ content, primaryPoint }) =>
              typeof content === 'string' ? null : (
                <ChartTooltipCard
                  content={content}
                  summary={primaryPoint && tooltipSummary?.(primaryPoint.datum)}
                />
              )
            }
          />
        </div>
        <div aria-hidden className="relative col-start-2 mt-2.5 h-4">
          {xLabels.map(({ key, text, position, className }) => (
            <span
              key={key}
              className={cn(
                'absolute whitespace-nowrap',
                // The last label ends just past the plot, as centring it could push it out of the card.
                position > 99 ? '-right-2' : '-translate-x-1/2',
                className
              )}
              style={position > 99 ? undefined : { left: `${position}%` }}
            >
              {text}
            </span>
          ))}
        </div>
      </div>
      {legend.length > 0 ? (
        <div
          aria-hidden
          className="flex items-center justify-center gap-4 pt-3"
        >
          {legend.map(({ label: name, colour }) => (
            <div key={name} className="flex items-center gap-1.5">
              <div
                className="size-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: colour }}
              />
              {name}
            </div>
          ))}
        </div>
      ) : null}
      <div className="sr-only">
        <Table>
          <TableCaption>{label}, as a table</TableCaption>
          <TableHeader>
            <TableRow>
              {table.columns.map((column) => (
                <TableHead key={column} scope="col">
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.rows.map(({ key, cells }) => (
              <TableRow key={key}>
                {cells.map((cell, index) => (
                  <TableCell key={table.columns[index]}>{cell}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
