import { describe, expect, it } from 'vitest';
import {
  formatPreciseCurrency,
  formatWholeCurrency,
} from '@/components/dashboard/dashboardFormat';

describe('dashboardFormat', () => {
  it('formats whole dollars with no fraction digits', () => {
    expect(formatWholeCurrency(5000)).toBe('$50');
    expect(formatWholeCurrency(0)).toBe('$0');
    expect(formatWholeCurrency(-5000)).toBe('-$50');
  });

  it('formats precise currency to the cent', () => {
    expect(formatPreciseCurrency(5000)).toBe('$50.00');
    expect(formatPreciseCurrency(23480)).toBe('$234.80');
  });
});
