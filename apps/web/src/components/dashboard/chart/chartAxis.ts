import { scaleLinear } from '@tanstack/charts/scales/linear';
import { cn } from '@ploutizo/ui/lib/utils';

export type ChartAxisLabel = {
  key: string;
  text: string;
  /** Where the label sits along the axis, as a percentage from its start. */
  position: number;
  /** Hides the label at chart widths with no room for it. */
  className?: string;
};

type AmountDomain = readonly [number, number];

/** Round amounts within the domain, for grid lines and their labels. */
export const amountTicks = (domain: AmountDomain, count: number): number[] =>
  scaleLinear().domain(domain).ticks(count);

export const amountPosition = (amount: number, domain: AmountDomain): number =>
  scaleLinear().domain(domain).range([0, 100])(amount) ?? 0;

/** Shows every other amount, zero included, where a narrow chart has no room for all of them side by side. */
export const amountLabelVisibility = (
  index: number,
  ticks: number[]
): string | undefined =>
  ticks.length > 3 && (index - ticks.indexOf(0)) % 2 !== 0
    ? 'hidden @md:block'
    : undefined;

/** The most gaps between bucket labels that fit a chart at least 0, 18, 28, 36 and 64rem wide. */
const MAX_GAPS = { base: 2, '2xs': 3, md: 5, xl: 7, '5xl': 12 };

/**
 * Shows every nth bucket label, counting back from the last, with n growing as the chart narrows. CSS picks n, not
 * a measurement, so the server's labels are the final ones.
 */
export const bucketLabelVisibility = (index: number, count: number): string => {
  const fromEnd = count - 1 - index;
  const isShown = (maxGaps: number) =>
    fromEnd % Math.max(1, Math.ceil((count - 1) / maxGaps)) === 0;
  return cn(
    isShown(MAX_GAPS.base) ? 'block' : 'hidden',
    isShown(MAX_GAPS['2xs']) ? '@2xs:block' : '@2xs:hidden',
    isShown(MAX_GAPS.md) ? '@md:block' : '@md:hidden',
    isShown(MAX_GAPS.xl) ? '@xl:block' : '@xl:hidden',
    isShown(MAX_GAPS['5xl']) ? '@5xl:block' : '@5xl:hidden'
  );
};
