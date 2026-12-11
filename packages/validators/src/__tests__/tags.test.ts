import { describe, expect, it } from 'vitest';
import { renameTagSchema, updateTagSchema } from '../tags';

describe('updateTagSchema', () => {
  it('accepts a new name', () => {
    expect(updateTagSchema.safeParse({ name: 'renamed' }).success).toBe(true);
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

  it('is the renameTagSchema alias', () => {
    expect(renameTagSchema).toBe(updateTagSchema);
  });
});
