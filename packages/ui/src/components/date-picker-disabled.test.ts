import { describe, expect, it } from 'vitest';
import { toCalendarDisabled } from './date-picker-disabled';

describe('toCalendarDisabled', () => {
  it('returns undefined when no after constraint is set', () => {
    expect(toCalendarDisabled()).toBeUndefined();
    expect(toCalendarDisabled({})).toBeUndefined();
  });

  it('ignores unparseable after dates', () => {
    expect(toCalendarDisabled({ after: 'not-a-date' })).toBeUndefined();
  });
});
