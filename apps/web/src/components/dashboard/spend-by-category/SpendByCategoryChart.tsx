import { useId, useMemo } from 'react';
import { barX, defineChart, rect, ruleX } from '@tanstack/charts';
import { decorative } from '@tanstack/charts/mark/decorative';
import { scaleBand } from '@tanstack/charts/scales/band';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { tooltip } from '@tanstack/charts/tooltip';
import { portal } from '@tanstack/charts/tooltip/portal';
import type { DashboardOverviewCategoryRow } from '@ploutizo/validators';
import { DashboardChart } from '@/components/dashboard/chart/DashboardChart';
import {
  amountLabelVisibility,
  amountPosition,
  amountTicks,
} from '@/components/dashboard/chart/chartAxis';
import { renderProportionalSvg } from '@/components/dashboard/chart/fluidSvg';
import {
  FADED_OPACITY,
  fadedColour,
} from '@/components/dashboard/dashboardChartColour';
import { amountDomain } from '@/components/dashboard/dashboardChartDomain';
import {
  formatPreciseCurrency,
  formatWholeCurrency,
} from '@/components/dashboard/dashboardFormat';
import {
  NEUTRAL_SERIES_COLOUR,
  categoryBarLayout,
  formatCategorySummary,
  toSpendByCategoryChartRows,
} from '@/components/dashboard/spend-by-category/spendByCategoryChartUtils';
import type {
  CategoryBar,
  SpendByCategoryChartRow,
} from '@/components/dashboard/spend-by-category/spendByCategoryChartUtils';
import type { SpendTrendSeriesLabels } from '@/components/dashboard/spend-trend/spendTrendChartUtils';

type SpendByCategoryChartProps = {
  categories: DashboardOverviewCategoryRow[];
  hasPriorSeries: boolean;
  seriesLabels: SpendTrendSeriesLabels;
};

/** A row scale whose band is one bar, placed within its row. */
const barScale = (rowKeys: string[], { start, size }: CategoryBar) =>
  scaleBand<string>()
    .domain(rowKeys)
    .paddingInner(1 - size)
    .paddingOuter((1 - size) / 2)
    .align(start / (1 - size));

const categoryDefinition = ({
  rows,
  domain,
  hasPriorSeries,
  currentLabel,
  priorLabel,
}: {
  rows: SpendByCategoryChartRow[];
  domain: [number, number];
  hasPriorSeries: boolean;
  currentLabel: string;
  priorLabel: string;
}) => {
  const rowKeys = rows.map((row) => row.key);
  const bars = categoryBarLayout(rows.length, hasPriorSeries);
  return defineChart({
    margin: 0,
    guides: false,
    marks: [
      decorative(
        ruleX(amountTicks(domain, 4), {
          id: 'grid',
          stroke: 'var(--border)',
          strokeOpacity: 0.5,
        })
      ),
      ...(domain[0] < 0
        ? [
            decorative(
              ruleX([0], {
                id: 'zero',
                stroke: 'var(--border)',
                strokeOpacity: 0.85,
              })
            ),
          ]
        : []),
      // The whole row answers the pointer and keyboard, so a short bar is as easy to read as a long one.
      rect(rows, {
        id: 'row',
        x1: () => domain[0],
        x2: () => domain[1],
        y: 'key',
        fill: 'transparent',
        inset: 0,
      }),
      decorative(
        barX(rows, {
          id: 'current',
          x1: 0,
          x2: 'current',
          y: 'key',
          yScale: 'current',
          fill: (row) => row.fill.current,
          radius: bars.current.radius,
        })
      ),
      ...(hasPriorSeries
        ? [
            decorative(
              barX(rows, {
                id: 'prior',
                x1: 0,
                x2: 'prior',
                y: 'key',
                yScale: 'prior',
                fill: (row) => row.fill.prior,
                radius: bars.prior.radius,
              })
            ),
          ]
        : []),
    ],
    scales: {
      x: { scale: scaleLinear().domain(domain) },
      y: { scale: scaleBand<string>().domain(rowKeys) },
      current: { channel: 'y', scale: barScale(rowKeys, bars.current) },
      prior: { channel: 'y', scale: barScale(rowKeys, bars.prior) },
    },
    focus: 'nearest-y',
    focusRing: false,
    maxFocusDistance: Number.POSITIVE_INFINITY,
    tooltip: {
      use: tooltip,
      portal,
      anchor: { x: 'pointer', y: 'value' },
      placement: ['bottom-right', 'bottom-left', 'top-right', 'top-left'],
      offset: 10,
      content: ([focused]) => {
        const { label, current, prior, indicator } = focused.datum;
        return {
          title: label,
          rows: [
            {
              label: currentLabel,
              value: formatPreciseCurrency(current),
              color: indicator.current,
            },
            ...(prior === null
              ? []
              : [
                  {
                    label: priorLabel,
                    value: formatPreciseCurrency(prior),
                    color: indicator.prior,
                  },
                ]),
          ],
        };
      },
    },
  });
};

/** Uncategorised's hatch, and the same hatch faded like every prior bar. The chart's fills refer to it by id. */
const HatchPatterns = ({ id, priorId }: { id: string; priorId: string }) => (
  <svg aria-hidden className="absolute size-0">
    <defs>
      {[
        { patternId: id, opacity: 1 },
        { patternId: priorId, opacity: FADED_OPACITY },
      ].map(({ patternId, opacity }) => (
        <pattern
          key={patternId}
          id={patternId}
          width={6}
          height={6}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <g opacity={opacity}>
            <rect
              width={6}
              height={6}
              fill={NEUTRAL_SERIES_COLOUR}
              fillOpacity={0.3}
            />
            <rect width={3} height={6} fill={NEUTRAL_SERIES_COLOUR} />
          </g>
        </pattern>
      ))}
    </defs>
  </svg>
);

export const SpendByCategoryChart = ({
  categories,
  hasPriorSeries,
  seriesLabels: { current: currentLabel, prior: priorLabel },
}: SpendByCategoryChartProps) => {
  // Unique per chart so two instances' patterns never collide; colons stripped for `url(#…)`.
  const hatchId = `uncategorised-hatch-${useId().replace(/:/g, '')}`;
  const priorHatchId = `${hatchId}-prior`;
  const rows = useMemo(
    () =>
      toSpendByCategoryChartRows(categories, {
        current: `url(#${hatchId})`,
        prior: `url(#${priorHatchId})`,
      }),
    [categories, hatchId, priorHatchId]
  );
  // Rows net refunds against spend, so a bar can run left of zero; prior bars are only drawn with a prior window.
  const domain = useMemo(
    () =>
      amountDomain(
        rows.flatMap((row) => [row.current, hasPriorSeries ? row.prior : null])
      ),
    [rows, hasPriorSeries]
  );
  const definition = useMemo(
    () =>
      categoryDefinition({
        rows,
        domain,
        hasPriorSeries,
        currentLabel,
        priorLabel,
      }),
    [rows, domain, hasPriorSeries, currentLabel, priorLabel]
  );

  return (
    <>
      <HatchPatterns id={hatchId} priorId={priorHatchId} />
      <DashboardChart
        definition={definition}
        renderSvg={renderProportionalSvg}
        label="Spend by category"
        yAxis={
          <div className="flex h-full max-w-30 flex-col">
            {rows.map((row) => (
              <div
                key={row.key}
                className="flex min-h-0 flex-1 items-center justify-end"
              >
                <span className="truncate">{row.label}</span>
              </div>
            ))}
          </div>
        }
        xLabels={amountTicks(domain, 4).map((amount, index, ticks) => ({
          key: String(amount),
          text: formatWholeCurrency(amount),
          position: amountPosition(amount, domain),
          className: amountLabelVisibility(index, ticks),
        }))}
        // The legend explains the treatment, solid against faded, as each row has its own colour.
        legend={
          hasPriorSeries
            ? [
                { label: currentLabel, colour: NEUTRAL_SERIES_COLOUR },
                {
                  label: priorLabel,
                  colour: fadedColour(NEUTRAL_SERIES_COLOUR),
                },
              ]
            : []
        }
        tooltipSummary={formatCategorySummary}
        table={{
          columns: [
            'Category',
            currentLabel,
            ...(hasPriorSeries ? [priorLabel] : []),
            'Summary',
          ],
          rows: rows.map((row) => ({
            key: row.key,
            cells: [
              row.label,
              formatPreciseCurrency(row.current),
              ...(hasPriorSeries
                ? [
                    row.prior === null
                      ? 'None'
                      : formatPreciseCurrency(row.prior),
                  ]
                : []),
              formatCategorySummary(row),
            ],
          })),
        }}
      />
    </>
  );
};
