import { describe, expect, it } from 'vitest';
import { createAccountSchema, updateAccountSchema } from '../accounts';
import { createCategorySchema } from '../categories';
import { createTagSchema } from '../tags';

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

  it('rejects whitespace-only account names on create and update', () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    expect(
      createAccountSchema.safeParse({
        name: '   ',
        type: 'e_transfer',
        memberIds: [ownerId],
      }).success
    ).toBe(false);
    expect(updateAccountSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('trims padded account names on create and update', () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const created = createAccountSchema.parse({
      name: '  Everyday  ',
      type: 'e_transfer',
      memberIds: [ownerId],
    });
    expect(created.name).toBe('Everyday');
    expect(updateAccountSchema.parse({ name: '  Everyday  ' }).name).toBe(
      'Everyday'
    );
  });
});
