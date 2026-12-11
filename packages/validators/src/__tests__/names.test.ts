import { describe, expect, it } from 'vitest';
import { createCategorySchema } from '../categories';
import { createTagSchema } from '../tags';

// Regression guard from the agent-text ablation: 8 of 9 independent
// implementations accepted whitespace-only names at the schema layer
// (min(1) without trim), storing them verbatim or trimming to "".
describe('name schemas trim before validating', () => {
  it('rejects whitespace-only tag names', () => {
    expect(createTagSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('trims padded tag names', () => {
    expect(createTagSchema.parse({ name: '  Food  ' }).name).toBe('Food');
  });

  it('rejects whitespace-only category names', () => {
    const result = createCategorySchema.safeParse({
      name: '   ',
      colour: 'red-300',
    });
    expect(result.success).toBe(false);
  });

  it('trims padded category names', () => {
    const parsed = createCategorySchema.parse({
      name: '  Bills  ',
      colour: 'red-300',
    });
    expect(parsed.name).toBe('Bills');
  });
});
