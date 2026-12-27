import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SpendTrendChart } from '@/components/dashboard/spend-trend/SpendTrendChart';
import type { SpendTrendSegmentedPoint } from '@/components/dashboard/spend-trend/spendTrendChartUtils';

/** The strokes the server draws, less the invisible one that answers the pointer. */
const serverStrokes = (data: SpendTrendSegmentedPoint[]) => {
  const page = document.createElement('div');
  page.innerHTML = renderToString(
    <SpendTrendChart
      data={data}
      grain="month"
      hasPriorSeries
      seriesLabels={{ current: 'This period', prior: 'Prior period' }}
    />
  );
  return [...page.querySelectorAll('svg path:not([stroke-opacity="0"])')].map(
    (path) => ({
      width: path.getAttribute('stroke-width'),
      cap: path.getAttribute('stroke-linecap'),
      dash: path.getAttribute('stroke-dasharray'),
    })
  );
};

const point = (
  bucketStart: string,
  amounts: Partial<SpendTrendSegmentedPoint>
) =>
  ({
    bucketStart,
    current: 72600,
    complete: null,
    partial: null,
    prior: 50000,
    ...amounts,
  }) as SpendTrendSegmentedPoint;

describe('SpendTrendChart', () => {
  it.each(['complete', 'partial'])(
    'draws a dot for each series of a single %s bucket',
    (series) => {
      const dot = { width: '6', cap: 'round', dash: null };
      expect(serverStrokes([point('2026-12-01', { [series]: 72600 })])).toEqual(
        [dot, dot]
      );
    }
  );

  it('draws prior as dashes with open gaps', () => {
    expect(
      serverStrokes([
        point('2026-11-01', { complete: 72600 }),
        point('2026-12-01', { complete: 72600 }),
      ])
    ).toContainEqual({ width: '2', cap: 'butt', dash: '6 4' });
  });
});
