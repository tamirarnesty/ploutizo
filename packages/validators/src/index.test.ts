import { describe, expect, it } from 'vitest';
import {
  AccountFormSchema,
  CategoryFormSchema,
  HouseholdSettingsFormSchema,
  createAccountSchema,
  mergeAccountInstitutionViolation,
  mergeAccountStatementDueDay,
  persistAccountStatementDueDay,
  toAccountWritePayload,
  updateAccountSchema,
  updateHouseholdSettingsSchema,
} from './index';

const OWNER_ID = '123e4567-e89b-12d3-a456-426614174000';

describe('createAccountSchema', () => {
  it('allows cash accounts without a Financial institution', () => {
    for (const type of ['prepaid_cash', 'e_transfer']) {
      const result = createAccountSchema.safeParse({
        name: 'Cash',
        type,
        memberIds: [OWNER_ID],
      });
      expect(result.success).toBe(true);
    }
  });

  it('accepts optional fields', () => {
    const result = createAccountSchema.safeParse({
      name: 'Visa',
      type: 'credit_card',
      institutionId: 'td',
      lastFour: '1234',
      statementDueDay: 15,
      memberIds: [OWNER_ID],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.statementDueDay).toBe(15);
    }
  });

  it('rejects lastFour longer than 4 chars', () => {
    const result = createAccountSchema.safeParse({
      name: 'Test',
      type: 'chequing',
      institutionId: 'td',
      lastFour: '12345',
      memberIds: [OWNER_ID],
    });
    expect(result.success).toBe(false);
  });

  it('accepts statementDueDay 29–31 on credit cards', () => {
    for (const day of [29, 30, 31]) {
      const result = createAccountSchema.safeParse({
        name: 'Visa',
        type: 'credit_card',
        institutionId: 'td',
        statementDueDay: day,
        memberIds: [OWNER_ID],
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.statementDueDay).toBe(day);
      }
    }
  });

  it('rejects statementDueDay outside 1–31', () => {
    for (const day of [0, 32]) {
      const result = createAccountSchema.safeParse({
        name: 'Visa',
        type: 'credit_card',
        institutionId: 'td',
        statementDueDay: day,
        memberIds: [OWNER_ID],
      });
      expect(result.success).toBe(false);
    }
  });
});

describe('updateAccountSchema', () => {
  it('accepts empty object (all fields optional)', () => {
    const result = updateAccountSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('accepts partial update', () => {
    const result = updateAccountSchema.safeParse({ name: 'New Name' });
    expect(result.success).toBe(true);
  });

  it('mergeAccountInstitutionViolation validates merged PATCH state', () => {
    expect(
      mergeAccountInstitutionViolation(
        { type: 'credit_card', institutionId: 'td' },
        {}
      )
    ).toBeNull();
    expect(
      mergeAccountInstitutionViolation(
        { type: 'credit_card', institutionId: null },
        {}
      )
    ).toBe('Financial institution is required.');
    expect(
      mergeAccountInstitutionViolation(
        { type: 'chequing', institutionId: 'td' },
        { institutionId: null }
      )
    ).toBe('Financial institution is required.');
  });

  it('rejects clearing the Financial institution on a required account type', () => {
    const result = updateAccountSchema.safeParse({
      type: 'credit_card',
      institutionId: null,
    });
    expect(result.success).toBe(false);
  });

  it('rejects clearing the Financial institution without a cash account type', () => {
    const result = updateAccountSchema.safeParse({ institutionId: null });
    expect(result.success).toBe(false);
  });

  it('accepts clearing the Financial institution on a cash account', () => {
    const result = updateAccountSchema.safeParse({
      type: 'prepaid_cash',
      institutionId: null,
    });
    expect(result.success).toBe(true);
  });

  it('accepts archivedAt as ISO datetime string', () => {
    const result = updateAccountSchema.safeParse({
      archivedAt: '2024-01-01T00:00:00Z',
    });
    expect(result.success).toBe(true);
  });

  it('accepts archivedAt as null', () => {
    const result = updateAccountSchema.safeParse({ archivedAt: null });
    expect(result.success).toBe(true);
  });

  it('rejects invalid type in partial update', () => {
    const result = updateAccountSchema.safeParse({ type: 'bad_type' });
    expect(result.success).toBe(false);
  });

  it('may omit memberIds but rejects an empty owner list', () => {
    expect(updateAccountSchema.safeParse({ name: 'Renamed' }).success).toBe(
      true
    );
    const empty = updateAccountSchema.safeParse({ memberIds: [] });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(
        empty.error.issues.some(
          (i) => i.message === 'At least one owner is required.'
        )
      ).toBe(true);
    }
  });

  it('accepts statementDueDay null or 1–31', () => {
    expect(
      updateAccountSchema.safeParse({ statementDueDay: null }).success
    ).toBe(true);
    expect(updateAccountSchema.safeParse({ statementDueDay: 31 }).success).toBe(
      true
    );
    expect(updateAccountSchema.safeParse({ statementDueDay: 32 }).success).toBe(
      false
    );
  });
});

describe('updateHouseholdSettingsSchema', () => {
  it('accepts zero threshold', () => {
    const result = updateHouseholdSettingsSchema.safeParse({
      settlementThreshold: 0,
    });
    expect(result.success).toBe(true);
  });

  it('accepts null threshold', () => {
    const result = updateHouseholdSettingsSchema.safeParse({
      settlementThreshold: null,
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-integer threshold', () => {
    const result = updateHouseholdSettingsSchema.safeParse({
      settlementThreshold: 49.99,
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing settlementThreshold', () => {
    const result = updateHouseholdSettingsSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe('AccountFormSchema', () => {
  it('rejects empty name with correct message', () => {
    const result = AccountFormSchema.safeParse({
      name: '',
      type: 'chequing',
      memberIds: [OWNER_ID],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const nameErrors = result.error.issues.filter((i) =>
        i.path.includes('name')
      );
      expect(nameErrors[0]?.message).toBe('Account name is required.');
    }
  });

  it('rejects invalid type with invalid_enum_value error', () => {
    const result = AccountFormSchema.safeParse({
      name: 'x',
      type: 'invalid_type',
      memberIds: [OWNER_ID],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const typeErrors = result.error.issues.filter((i) =>
        i.path.includes('type')
      );
      expect(typeErrors[0]?.code).toBe('invalid_value');
    }
  });

  it('rejects non-uuid memberIds', () => {
    const result = AccountFormSchema.safeParse({
      name: 'x',
      type: 'chequing',
      memberIds: ['not-a-uuid'],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const memberErrors = result.error.issues.filter((i) =>
        i.path.some((p) => p === 'memberIds' || typeof p === 'number')
      );
      expect(memberErrors.length).toBeGreaterThan(0);
    }
  });

  it('nulls statement due day in the write payload for non-credit-card types', () => {
    const result = AccountFormSchema.safeParse({
      name: 'Chequing',
      type: 'chequing',
      institutionId: 'td',
      statementDueDay: '15',
      memberIds: [OWNER_ID],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.statementDueDay).toBeNull();
    }
  });
});

describe('toAccountWritePayload', () => {
  it('trims name, normalizes lastFour, and persists statement due day rules', () => {
    expect(
      toAccountWritePayload({
        name: '  Visa  ',
        type: 'credit_card',
        institutionId: 'td',
        lastFour: ' 4242 ',
        statementDueDay: '15',
        memberIds: ['123e4567-e89b-12d3-a456-426614174000'],
      })
    ).toEqual({
      name: 'Visa',
      type: 'credit_card',
      institutionId: 'td',
      lastFour: '4242',
      statementDueDay: 15,
      memberIds: ['123e4567-e89b-12d3-a456-426614174000'],
    });
  });
});

describe('persistAccountStatementDueDay', () => {
  it('keeps the day on credit cards and nulls it for every other type', () => {
    expect(persistAccountStatementDueDay('credit_card', 15)).toBe(15);
    expect(persistAccountStatementDueDay('credit_card', null)).toBeNull();
    expect(persistAccountStatementDueDay('chequing', 15)).toBeNull();
  });
});

describe('mergeAccountStatementDueDay', () => {
  it('always persists null when the saved type is not a credit card', () => {
    expect(
      mergeAccountStatementDueDay(
        { type: 'credit_card', statementDueDay: 15 },
        { type: 'chequing' }
      )
    ).toBeNull();
    expect(
      mergeAccountStatementDueDay(
        { type: 'chequing', statementDueDay: null },
        { statementDueDay: 15 }
      )
    ).toBeNull();
  });

  it('applies an explicit day on credit cards and leaves omitted days unchanged', () => {
    expect(
      mergeAccountStatementDueDay(
        { type: 'credit_card', statementDueDay: 15 },
        { statementDueDay: 28 }
      )
    ).toBe(28);
    expect(
      mergeAccountStatementDueDay(
        { type: 'credit_card', statementDueDay: 15 },
        {}
      )
    ).toBeUndefined();
  });
});

describe('CategoryFormSchema', () => {
  it('rejects empty name with correct message', () => {
    const result = CategoryFormSchema.safeParse({
      name: '',
      colour: 'green-500',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const nameErrors = result.error.issues.filter((i) =>
        i.path.includes('name')
      );
      expect(nameErrors[0]?.message).toBe('Category name is required.');
    }
  });
});

describe('HouseholdSettingsFormSchema', () => {
  it('rejects custom amounts that round below one cent', () => {
    const result = HouseholdSettingsFormSchema.safeParse({
      thresholdMode: 'custom',
      thresholdDollars: 0.004,
    });
    expect(result.success).toBe(false);
  });

  it('rejects custom threshold without a dollar amount', () => {
    const result = HouseholdSettingsFormSchema.safeParse({
      thresholdMode: 'custom',
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty object because thresholdMode is required', () => {
    const result = HouseholdSettingsFormSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});
