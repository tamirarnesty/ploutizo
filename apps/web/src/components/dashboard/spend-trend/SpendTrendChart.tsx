import { useMemo } from 'react';
import { crosshair, defineChart, dot, lineY, ruleY } from '@tanstack/charts';
import { d3Curve } from '@tanstack/charts/d3/shape';
import { whenFocused } from '@tanstack/charts/focus/mark';
import { decorative } from '@tanstack/charts/mark/decorative';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scalePoint } from '@tanstack/charts/scales/point';
import { tooltip } from '@tanstack/charts/tooltip';
import { portal } from '@tanstack/charts/tooltip/portal';
import { curveMonotoneX } from 'd3-shape';
import type { DashboardOverviewGrain } from '@ploutizo/types';
import { DashboardChart } from '@/components/dashboard/chart/DashboardChart';
import {
  amountPosition,
  amountTicks,
  bucketLabelVisibility,
} from '@/components/dashboard/chart/chartAxis';
import { renderStretchedSvg } from '@/components/dashboard/chart/fluidSvg';
import { fadedColour } from '@/components/dashboard/dashboardChartColour';
import { amountDomain } from '@/components/dashboard/dashboardChartDomain';
import { formatWholeCurrency } from '@/components/dashboard/dashboardFormat';
import { formatTrendBucket } from '@/components/dashboard/spend-trend/spendTrendChartUtils';
import type {
  SpendTrendSegmentedPoint,
  SpendTrendSeriesLabels,
} from '@/components/dashboard/spend-trend/spendTrendChartUtils';

type SpendTrendChartProps = {
  data: SpendTrendSegmentedPoint[];
  grain: DashboardOverviewGrain;
  hasPriorSeries: boolean;
  seriesLabels: SpendTrendSeriesLabels;
};

const CURRENT_COLOUR = 'var(--chart-1)';
// Prior is the current colour, faded (and dashed below), as on every dashboard chart.
const PRIOR_COLOUR = fadedColour(CURRENT_COLOUR);

const curve = d3Curve(curveMonotoneX);

/** One bucket has no line to draw, so its round cap shows it as a dot. */
const DOT_STROKE = { strokeWidth: 6, lineCap: 'round' } as const;

const trendDefinition = ({
  data,
  domain,
  grain,
  hasPriorSeries,
  currentLabel,
  priorLabel,
}: Pick<SpendTrendChartProps, 'data' | 'grain' | 'hasPriorSeries'> & {
  domain: [number, number];
  currentLabel: string;
  priorLabel: string;
}) => {
  const isSingleBucket = data.length === 1;
  return defineChart({
    margin: 0,
    guides: false,
    marks: [
      decorative(
        ruleY(amountTicks(domain, 4), {
          id: 'grid',
          stroke: 'var(--border)',
          strokeOpacity: 0.5,
        })
      ),
      ...(domain[0] < 0
        ? [
            decorative(
              ruleY([0], {
                id: 'zero',
                stroke: 'var(--border)',
                strokeOpacity: 0.85,
              })
            ),
          ]
        : []),
      // Answers the pointer and keyboard for every bucket; the strokes below draw the visible line.
      lineY(data, {
        id: 'current',
        x: 'bucketStart',
        y: 'current',
        strokeOpacity: 0,
      }),
      crosshair({ y: false, stroke: 'var(--border)', strokeOpacity: 1 }),
      decorative(
        lineY(data, {
          id: 'complete',
          x: 'bucketStart',
          y: 'complete',
          stroke: CURRENT_COLOUR,
          ...(isSingleBucket ? DOT_STROKE : { strokeWidth: 2 }),
          curve,
        })
      ),
      // In-progress buckets: faded like prior, but dotted so the two never read alike.
      decorative(
        lineY(data, {
          id: 'partial',
          x: 'bucketStart',
          y: 'partial',
          stroke: PRIOR_COLOUR,
          ...(isSingleBucket
            ? DOT_STROKE
            : { strokeWidth: 2, strokeDasharray: '0 5', lineCap: 'round' }),
          curve,
        })
      ),
      ...(hasPriorSeries
        ? [
            decorative(
              lineY(data, {
                id: 'prior',
                x: 'bucketStart',
                y: 'prior',
                stroke: PRIOR_COLOUR,
                // Round caps, the library's default, would nearly fill the gaps.
                ...(isSingleBucket
                  ? DOT_STROKE
                  : {
                      strokeWidth: 2,
                      strokeDasharray: '6 4',
                      lineCap: 'butt',
                    }),
                curve,
              })
            ),
            whenFocused(
              dot(data, {
                id: 'prior-focus',
                x: 'bucketStart',
                y: 'prior',
                r: 4,
                fill: PRIOR_COLOUR,
              }),
              { match: 'x' }
            ),
          ]
        : []),
      whenFocused(
        dot(data, {
          id: 'current-focus',
          x: 'bucketStart',
          y: 'current',
          r: 4,
          fill: CURRENT_COLOUR,
        }),
        { match: 'x' }
      ),
    ],
    scales: {
      x: {
        scale: scalePoint<string>().domain(
          data.map((point) => point.bucketStart)
        ),
      },
      y: { scale: scaleLinear().domain(domain) },
    },
    focus: 'nearest-x',
    focusRing: false,
    maxFocusDistance: Number.POSITIVE_INFINITY,
    tooltip: {
      use: tooltip,
      portal,
      anchor: { x: 'value', y: 'pointer' },
      placement: ['bottom-right', 'bottom-left', 'top-right', 'top-left'],
      offset: 10,
      content: ([focused]) => {
        const { bucketStart, current, prior } = focused.datum;
        return {
          title: formatTrendBucket(bucketStart, grain, 'tooltip'),
          rows: [
            {
              label: currentLabel,
              value: formatWholeCurrency(current),
              color: CURRENT_COLOUR,
            },
            ...(prior === null
              ? []
              : [
                  {
                    label: priorLabel,
                    value: formatWholeCurrency(prior),
                    color: PRIOR_COLOUR,
                  },
                ]),
          ],
        };
      },
    },
  });
};

export const SpendTrendChart = ({
  data,
  grain,
  hasPriorSeries,
  seriesLabels: { current: currentLabel, prior: priorLabel },
}: SpendTrendChartProps) => {
  const domain = useMemo(
    () => amountDomain(data.flatMap((point) => [point.current, point.prior])),
    [data]
  );
  const definition = useMemo(
    () =>
      trendDefinition({
        data,
        domain,
        grain,
        hasPriorSeries,
        currentLabel,
        priorLabel,
      }),
    [data, domain, grain, hasPriorSeries, currentLabel, priorLabel]
  );

  return (
    <DashboardChart
      definition={definition}
      renderSvg={renderStretchedSvg}
      label="Spend trend"
      yAxis={
        // Every label shares one grid cell, so the column is as wide as the widest.
        <div className="grid h-full">
          {amountTicks(domain, 4).map((amount) => (
            <span
              key={amount}
              className="relative col-start-1 row-start-1 h-0 text-right leading-0"
              style={{ top: `${100 - amountPosition(amount, domain)}%` }}
            >
              {formatWholeCurrency(amount)}
            </span>
          ))}
        </div>
      }
      xLabels={data.map(({ bucketStart }, index) => ({
        key: bucketStart,
        text: formatTrendBucket(bucketStart, grain, 'axis'),
        position: data.length === 1 ? 50 : (index / (data.length - 1)) * 100,
        className: bucketLabelVisibility(index, data.length),
      }))}
      legend={
        hasPriorSeries
          ? [
              { label: currentLabel, colour: CURRENT_COLOUR },
              { label: priorLabel, colour: PRIOR_COLOUR },
            ]
          : []
      }
      table={{
        columns: [
          'Period start',
          currentLabel,
          ...(hasPriorSeries ? [priorLabel] : []),
        ],
        rows: data.map(({ bucketStart, current, prior }) => ({
          key: bucketStart,
          cells: [
            formatTrendBucket(bucketStart, grain, 'tooltip'),
            formatWholeCurrency(current),
            ...(hasPriorSeries
              ? [prior === null ? 'None' : formatWholeCurrency(prior)]
              : []),
          ],
        })),
      }}
    />
  );
};
