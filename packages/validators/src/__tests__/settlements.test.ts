import { describe, expect, it } from 'vitest';
import { createSettlementSchema } from '../settlements';

const memberA = '550e8400-e29b-41d4-a716-446655440001';

const validPayload = {
  assignees: [{ memberId: memberA }],
  accountId: '550e8400-e29b-41d4-a716-446655440002',
  counterpartAccountId: '550e8400-e29b-41d4-a716-446655440003',
  amountCents: 12_500,
  date: '2026-05-08',
};

describe('createSettlementSchema — notes field (Phase 4.2 extension)', () => {
  it('accepts payload with notes as a non-empty string', () => {
    const result = createSettlementSchema.safeParse({
      ...validPayload,
      notes: 'paid via Interac transfer',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.notes).toBe('paid via Interac transfer');
    }
  });

  it('accepts payload with empty string notes', () => {
    const result = createSettlementSchema.safeParse({
      ...validPayload,
      notes: '',
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-string notes', () => {
    const result = createSettlementSchema.safeParse({
      ...validPayload,
      notes: 123,
    });
    expect(result.success).toBe(false);
  });

  it('rejects notes longer than 1000 characters', () => {
    const result = createSettlementSchema.safeParse({
      ...validPayload,
      notes: 'a'.repeat(1001),
    });
    expect(result.success).toBe(false);
  });

  it('accepts notes exactly 1000 characters', () => {
    const result = createSettlementSchema.safeParse({
      ...validPayload,
      notes: 'a'.repeat(1000),
    });
    expect(result.success).toBe(true);
  });
});

describe('createSettlementSchema — assignees', () => {
  it('rejects empty assignees array', () => {
    expect(
      createSettlementSchema.safeParse({ ...validPayload, assignees: [] })
        .success
    ).toBe(false);
  });

  it('rejects duplicate memberId in assignees', () => {
    const result = createSettlementSchema.safeParse({
      ...validPayload,
      assignees: [{ memberId: memberA }, { memberId: memberA }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-UUID memberId', () => {
    expect(
      createSettlementSchema.safeParse({
        ...validPayload,
        assignees: [{ memberId: 'not-a-uuid' }],
      }).success
    ).toBe(false);
  });
});
