import { describe, expect, it } from 'vitest';
import { updateTagSchema } from '../tags';

describe('updateTagSchema', () => {
  it('accepts a name', () => {
    const result = updateTagSchema.safeParse({ name: 'vacation' });
    expect(result.success).toBe(true);
  });

  it('rejects a missing name', () => {
    expect(updateTagSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an empty name', () => {
    const result = updateTagSchema.safeParse({ name: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Tag name is required.');
    }
  });

  it('rejects a non-string name', () => {
    expect(updateTagSchema.safeParse({ name: 42 }).success).toBe(false);
  });
});
