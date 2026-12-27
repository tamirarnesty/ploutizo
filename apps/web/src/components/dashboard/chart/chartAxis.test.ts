import { describe, expect, it } from 'vitest';
import {
  amountLabelVisibility,
  amountPosition,
  amountTicks,
  bucketLabelVisibility,
} from '@/components/dashboard/chart/chartAxis';

describe('amountTicks', () => {
  it('returns round amounts within the domain, zero included', () => {
    expect(amountTicks([-86000, 158000], 3)).toEqual([0, 100000]);
    expect(amountTicks([0, 94100], 4)).toEqual([0, 20000, 40000, 60000, 80000]);
  });
});

describe('amountPosition', () => {
  it('places an amount as a percentage of the domain', () => {
    expect(amountPosition(0, [-500, 1500])).toBe(25);
  });
});

describe('amountLabelVisibility', () => {
  const alwaysShown = (ticks: number[]) =>
    ticks.filter((_, index) => !amountLabelVisibility(index, ticks));

  it('keeps zero and every other amount in a narrow chart', () => {
    expect(alwaysShown([-500, 0, 500, 1000, 1500])).toEqual([0, 1000]);
    expect(alwaysShown([0, 500, 1000])).toEqual([0, 500, 1000]);
  });
});

describe('bucketLabelVisibility', () => {
  const shownAt = (count: number, shown: RegExp) =>
    Array.from({ length: count }, (_, index) => index).filter((index) =>
      shown.test(bucketLabelVisibility(index, count))
    );

  it('shows fewer labels in a narrower chart, always with the last', () => {
    expect(shownAt(27, /(^| )block/)).toEqual([0, 13, 26]);
    expect(shownAt(27, /@2xs:block/)).toEqual([8, 17, 26]);
    expect(shownAt(27, /@md:block/)).toEqual([2, 8, 14, 20, 26]);
    expect(shownAt(27, /@xl:block/)).toEqual([2, 6, 10, 14, 18, 22, 26]);
    expect(shownAt(27, /@5xl:block/)).toHaveLength(9);
  });

  it('shows every label when they all fit, and the only one', () => {
    expect(shownAt(3, /(^| )block/)).toEqual([0, 1, 2]);
    expect(shownAt(1, /(^| )block/)).toEqual([0]);
  });
});
