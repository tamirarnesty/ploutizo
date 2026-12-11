import { describe, expect, it } from 'vitest';
import { updateTagSchema } from '../tags';

describe('updateTagSchema', () => {
  it('accepts a name', () => {
    expect(updateTagSchema.parse({ name: 'renamed' })).toEqual({
      name: 'renamed',
    });
  });

  it('rejects a missing name', () => {
    expect(updateTagSchema.safeParse({}).success).toBe(false);
  });

  it('rejects an empty name with the tag-required message', () => {
    const result = updateTagSchema.safeParse({ name: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Tag name is required.');
    }
  });
});
