import { describe, expect, it } from 'vitest';
import { BILL_PAYMENT_CATEGORY_NAME } from '@ploutizo/types';
import {
  classifyImportRows,
  createImportRowClassifier,
} from './classify-import-rows';
import type {
  ClassifyImportContext,
  ClassifyImportRowInput,
} from './classify-import-rows';

const BILL_PAYMENT_CATEGORY_ID = 'cat-bill-payment';
const DINING_CATEGORY_ID = 'cat-dining';
const GROCERIES_CATEGORY_ID = 'cat-groceries';
const TAMIR_ID = 'member-tamir';
const ALEX_ID = 'member-alex';
const FOOD_TAG_ID = 'tag-food';
const ERRANDS_TAG_ID = 'tag-errands';
const RULE_TAG_ID = 'tag-rule';

const baseRow = (
  overrides: Partial<ClassifyImportRowInput> = {}
): ClassifyImportRowInput => ({
  parsedType: 'expense',
  parsedDescription: 'Coffee',
  csvCategoryName: null,
  csvAssigneeName: null,
  csvTagNames: [],
  externalId: null,
  ...overrides,
});

const baseContext = (
  overrides: Partial<ClassifyImportContext> = {}
): ClassifyImportContext => ({
  catalogs: {
    categories: [
      { id: BILL_PAYMENT_CATEGORY_ID, name: BILL_PAYMENT_CATEGORY_NAME },
      { id: DINING_CATEGORY_ID, name: 'Dining' },
      { id: GROCERIES_CATEGORY_ID, name: 'Groceries' },
    ],
    tags: [
      { id: FOOD_TAG_ID, name: 'food' },
      { id: ERRANDS_TAG_ID, name: 'errands' },
      { id: RULE_TAG_ID, name: 'rewards' },
    ],
    members: [
      {
        id: TAMIR_ID,
        firstName: 'Tamir',
        lastName: 'Arnesty',
        email: 'tamir@example.com',
        imageUrl: null,
      },
      {
        id: ALEX_ID,
        firstName: 'Alex',
        lastName: 'Smith',
        email: 'alex@example.com',
        imageUrl: null,
      },
    ],
  },
  merchantRules: [],
  accountOwnerMemberIds: [],
  ...overrides,
});

const classifyOne = (
  row: ClassifyImportRowInput,
  context: ClassifyImportContext = baseContext()
) => classifyImportRows([row], context)[0];

describe('classifyImportRows — settlement', () => {
  it('classifies sanitized bill-payment phrases after punctuation and whitespace collapse', () => {
    expect(
      classifyOne(
        baseRow({
          parsedType: 'refund',
          parsedDescription: '  payment-received   thank you. ',
        })
      ).reviewType
    ).toBe('settlement');
    expect(
      classifyOne(
        baseRow({
          parsedType: 'refund',
          parsedDescription: 'paiement-merci',
        })
      ).reviewType
    ).toBe('settlement');
  });

  it('classifies a bill-payment hint as a settlement even on an expense baseline', () => {
    expect(
      classifyOne(
        baseRow({
          parsedDescription: 'PC FINANCIAL PAYMENT',
          classificationHint: 'bill_payment',
        })
      ).reviewType
    ).toBe('settlement');
  });

  it('protects an explicit parsed settlement and still assigns Bill Payment', () => {
    expect(
      classifyOne(
        baseRow({
          parsedType: 'settlement',
          parsedDescription: 'Visa payment',
        })
      )
    ).toMatchObject({
      reviewType: 'settlement',
      reviewDescription: BILL_PAYMENT_CATEGORY_NAME,
      reviewCategoryId: BILL_PAYMENT_CATEGORY_ID,
      reviewAssigneeMemberIds: [],
      reviewTagIds: [],
      reviewCounterpartAccountId: null,
      reviewRefundOf: null,
    });
  });

  it('does not apply merchant rules or ownership defaults to settlements', () => {
    const classified = classifyOne(
      baseRow({
        parsedType: 'refund',
        parsedDescription: 'PAYMENT THANK YOU',
        csvCategoryName: 'Dining',
        csvAssigneeName: 'Tamir Arnesty',
        csvTagNames: ['food'],
      }),
      baseContext({
        merchantRules: [
          {
            pattern: 'PAYMENT THANK YOU',
            matchType: 'contains',
            renameTo: 'Should Not Apply',
            categoryId: DINING_CATEGORY_ID,
            assigneeId: TAMIR_ID,
            tagIds: [RULE_TAG_ID],
          },
        ],
        accountOwnerMemberIds: [TAMIR_ID, ALEX_ID],
      })
    );

    expect(classified).toMatchObject({
      reviewType: 'settlement',
      reviewDescription: BILL_PAYMENT_CATEGORY_NAME,
      reviewCategoryId: BILL_PAYMENT_CATEGORY_ID,
      reviewAssigneeMemberIds: [],
      reviewTagIds: [],
    });
  });

  it('does not apply a matching regex rule to a settlement', () => {
    expect(
      classifyOne(
        baseRow({
          parsedType: 'settlement',
          parsedDescription: 'AMAZON PAYMENT',
        }),
        baseContext({
          merchantRules: [
            {
              pattern: '^amazon',
              matchType: 'regex',
              renameTo: 'Should Not Apply',
              categoryId: DINING_CATEGORY_ID,
              assigneeId: TAMIR_ID,
              tagIds: [RULE_TAG_ID],
            },
          ],
          accountOwnerMemberIds: [TAMIR_ID],
        })
      )
    ).toMatchObject({
      reviewType: 'settlement',
      reviewDescription: BILL_PAYMENT_CATEGORY_NAME,
      reviewCategoryId: BILL_PAYMENT_CATEGORY_ID,
      reviewAssigneeMemberIds: [],
      reviewTagIds: [],
    });
  });

  it('leaves settlement category empty when Bill Payment is missing from catalogs', () => {
    expect(
      classifyOne(
        baseRow({
          parsedType: 'settlement',
          parsedDescription: 'Visa payment',
        }),
        baseContext({
          catalogs: {
            categories: [{ id: DINING_CATEGORY_ID, name: 'Dining' }],
            tags: [],
            members: [],
          },
        })
      ).reviewCategoryId
    ).toBeNull();
  });
});

describe('classifyImportRows — merchant rules and precedence', () => {
  const coffeeRule = {
    pattern: 'STARBUCKS',
    matchType: 'contains' as const,
    renameTo: 'Starbucks',
    categoryId: DINING_CATEGORY_ID,
    assigneeId: TAMIR_ID,
    tagIds: [RULE_TAG_ID],
  };

  it('applies a matching merchant rule to a refund', () => {
    expect(
      classifyOne(
        baseRow({
          parsedType: 'refund',
          parsedDescription: 'STARBUCKS #123',
        }),
        baseContext({ merchantRules: [coffeeRule] })
      )
    ).toMatchObject({
      reviewType: 'refund',
      reviewDescription: 'Starbucks',
      reviewCategoryId: DINING_CATEGORY_ID,
      reviewAssigneeMemberIds: [TAMIR_ID],
      reviewTagIds: [RULE_TAG_ID],
    });
  });

  it('applies the first matching merchant rule to an expense', () => {
    expect(
      classifyOne(
        baseRow({
          parsedDescription: 'STARBUCKS #123',
        }),
        baseContext({
          merchantRules: [
            coffeeRule,
            {
              ...coffeeRule,
              pattern: 'STARBUCKS #123',
              matchType: 'exact',
              renameTo: 'Later Rule',
              categoryId: GROCERIES_CATEGORY_ID,
            },
          ],
        })
      )
    ).toMatchObject({
      reviewType: 'expense',
      reviewDescription: 'Starbucks',
      reviewCategoryId: DINING_CATEGORY_ID,
      reviewAssigneeMemberIds: [TAMIR_ID],
      reviewTagIds: [RULE_TAG_ID],
    });
  });

  it('lets resolved CSV hints override merchant-rule values', () => {
    expect(
      classifyOne(
        baseRow({
          parsedDescription: 'STARBUCKS #123',
          csvCategoryName: 'Groceries',
          csvAssigneeName: 'Alex Smith',
          csvTagNames: ['food', 'errands'],
        }),
        baseContext({ merchantRules: [coffeeRule] })
      )
    ).toMatchObject({
      reviewDescription: 'Starbucks',
      reviewCategoryId: GROCERIES_CATEGORY_ID,
      reviewAssigneeMemberIds: [ALEX_ID],
      reviewTagIds: [FOOD_TAG_ID, ERRANDS_TAG_ID],
    });
  });

  it('applies multiple resolved CSV assignee hints as shared assignees', () => {
    expect(
      classifyOne(
        baseRow({
          csvAssigneeName: 'Tamir; Alex',
        }),
        baseContext({ accountOwnerMemberIds: [TAMIR_ID] })
      ).reviewAssigneeMemberIds
    ).toEqual([TAMIR_ID, ALEX_ID]);
  });

  it('uses partially resolved multi-hint assignees without falling back to account owners', () => {
    expect(
      classifyOne(
        baseRow({
          csvAssigneeName: 'Tamir; nobody',
        }),
        baseContext({ accountOwnerMemberIds: [ALEX_ID] })
      ).reviewAssigneeMemberIds
    ).toEqual([TAMIR_ID]);
  });

  it('treats unresolved CSV hints as absent and continues to the next fallback', () => {
    expect(
      classifyOne(
        baseRow({
          parsedDescription: 'STARBUCKS #123',
          csvCategoryName: 'Travel',
          csvAssigneeName: 'Unknown Person',
          csvTagNames: ['missing'],
        }),
        baseContext({ merchantRules: [coffeeRule] })
      )
    ).toMatchObject({
      reviewCategoryId: DINING_CATEGORY_ID,
      reviewAssigneeMemberIds: [TAMIR_ID],
      reviewTagIds: [RULE_TAG_ID],
    });
  });

  it('falls back to account ownership when no rule or CSV assignee resolves', () => {
    expect(
      classifyOne(baseRow(), baseContext({ accountOwnerMemberIds: [TAMIR_ID] }))
        .reviewAssigneeMemberIds
    ).toEqual([TAMIR_ID]);
    expect(
      classifyOne(
        baseRow(),
        baseContext({ accountOwnerMemberIds: [TAMIR_ID, ALEX_ID] })
      ).reviewAssigneeMemberIds
    ).toEqual([TAMIR_ID, ALEX_ID]);
    expect(classifyOne(baseRow()).reviewAssigneeMemberIds).toEqual([]);
  });

  it('leaves unresolved category, tags, and assignee empty without failing', () => {
    expect(classifyOne(baseRow())).toMatchObject({
      reviewType: 'expense',
      reviewDescription: 'Coffee',
      reviewCategoryId: null,
      reviewAssigneeMemberIds: [],
      reviewTagIds: [],
    });
  });

  it('applies merchant rules to expense rows that are not settlements', () => {
    expect(
      classifyOne(
        baseRow({
          parsedDescription: 'PAYMENT THANK YOU',
        }),
        baseContext({
          merchantRules: [
            {
              pattern: 'PAYMENT THANK YOU',
              matchType: 'contains',
              renameTo: BILL_PAYMENT_CATEGORY_NAME,
              categoryId: BILL_PAYMENT_CATEGORY_ID,
              assigneeId: null,
              tagIds: [],
            },
          ],
        })
      )
    ).toMatchObject({
      reviewType: 'expense',
      reviewDescription: BILL_PAYMENT_CATEGORY_NAME,
      reviewCategoryId: BILL_PAYMENT_CATEGORY_ID,
    });
  });

  it.each(['PAYMENT RECEIVED FROM 1234', 'PAIEMENT RECU', 'Paiement reçu'])(
    'reads money in called "%s" as a settlement',
    (parsedDescription) => {
      expect(
        classifyOne(
          baseRow({ parsedType: 'refund', parsedDescription }),
          baseContext()
        ).reviewType
      ).toBe('settlement');
    }
  );

  it.each(['AMAZON.CA REFUND', 'REPAYMENTS STORE', 'PAYMENTUS'])(
    'keeps money in called "%s" a refund',
    (parsedDescription) => {
      expect(
        classifyOne(
          baseRow({ parsedType: 'refund', parsedDescription }),
          baseContext()
        ).reviewType
      ).toBe('refund');
    }
  );

  it('keeps the type a file states, whatever the wording', () => {
    expect(
      classifyOne(
        baseRow({
          parsedType: 'refund',
          parsedDescription: 'PAYMENT RECEIVED FROM 1234',
          classificationHint: 'stated_type',
        }),
        baseContext()
      ).reviewType
    ).toBe('refund');
  });

  it('applies a matching regex merchant rule', () => {
    expect(
      classifyOne(
        baseRow({ parsedDescription: 'AMAZON MARKETPLACE #123' }),
        baseContext({
          merchantRules: [
            {
              pattern: '^amazon\\s+marketplace',
              matchType: 'regex',
              renameTo: 'Amazon',
              categoryId: DINING_CATEGORY_ID,
              assigneeId: TAMIR_ID,
              tagIds: [RULE_TAG_ID],
            },
          ],
        })
      )
    ).toMatchObject({
      reviewType: 'expense',
      reviewDescription: 'Amazon',
      reviewCategoryId: DINING_CATEGORY_ID,
      reviewAssigneeMemberIds: [TAMIR_ID],
      reviewTagIds: [RULE_TAG_ID],
    });
  });

  it('never applies an invalid regex rule and does not throw on classifier creation', () => {
    const context = baseContext({
      merchantRules: [
        {
          pattern: '(',
          matchType: 'regex',
          renameTo: 'Should Not Apply',
          categoryId: DINING_CATEGORY_ID,
          assigneeId: TAMIR_ID,
          tagIds: [RULE_TAG_ID],
        },
      ],
    });
    expect(() => createImportRowClassifier(context)).not.toThrow();
    expect(
      classifyOne(
        baseRow({ parsedDescription: 'AMAZON (MARKETPLACE)' }),
        context
      )
    ).toMatchObject({
      reviewDescription: 'AMAZON (MARKETPLACE)',
      reviewCategoryId: null,
      reviewAssigneeMemberIds: [],
      reviewTagIds: [],
    });
  });

  it('applies the first matching regex rule over a later matching rule', () => {
    expect(
      classifyOne(
        baseRow({ parsedDescription: 'AMAZON MARKETPLACE #123' }),
        baseContext({
          merchantRules: [
            {
              pattern: '^amazon',
              matchType: 'regex',
              renameTo: 'First',
              categoryId: DINING_CATEGORY_ID,
              assigneeId: TAMIR_ID,
              tagIds: [RULE_TAG_ID],
            },
            {
              pattern: 'marketplace',
              matchType: 'regex',
              renameTo: 'Later',
              categoryId: GROCERIES_CATEGORY_ID,
              assigneeId: ALEX_ID,
              tagIds: [FOOD_TAG_ID],
            },
          ],
        })
      )
    ).toMatchObject({
      reviewDescription: 'First',
      reviewCategoryId: DINING_CATEGORY_ID,
      reviewAssigneeMemberIds: [TAMIR_ID],
      reviewTagIds: [RULE_TAG_ID],
    });
  });

  it('reuses one compiled regex rule across multiple rows from one classifier', () => {
    const classifyRow = createImportRowClassifier(
      baseContext({
        merchantRules: [
          {
            pattern: '^amazon',
            matchType: 'regex',
            renameTo: 'Amazon',
            categoryId: DINING_CATEGORY_ID,
            assigneeId: TAMIR_ID,
            tagIds: [RULE_TAG_ID],
          },
        ],
      })
    );
    const results = [
      'AMAZON MARKETPLACE #1',
      'amazon.com order #2',
      'AMAZON PRIME #3',
    ].map((parsedDescription) => classifyRow(baseRow({ parsedDescription })));

    expect(results).toHaveLength(3);
    for (const result of results) {
      expect(result).toMatchObject({
        reviewDescription: 'Amazon',
        reviewCategoryId: DINING_CATEGORY_ID,
        reviewAssigneeMemberIds: [TAMIR_ID],
        reviewTagIds: [RULE_TAG_ID],
      });
    }
  });

  it('falls through an invalid regex rule to a later matching rule', () => {
    expect(
      classifyOne(
        baseRow({ parsedDescription: 'AMAZON MARKETPLACE #123' }),
        baseContext({
          merchantRules: [
            {
              pattern: '(',
              matchType: 'regex',
              renameTo: 'Should Not Apply',
              categoryId: DINING_CATEGORY_ID,
              assigneeId: TAMIR_ID,
              tagIds: [RULE_TAG_ID],
            },
            {
              pattern: '^amazon',
              matchType: 'regex',
              renameTo: 'Amazon',
              categoryId: GROCERIES_CATEGORY_ID,
              assigneeId: ALEX_ID,
              tagIds: [FOOD_TAG_ID],
            },
          ],
        })
      )
    ).toMatchObject({
      reviewDescription: 'Amazon',
      reviewCategoryId: GROCERIES_CATEGORY_ID,
      reviewAssigneeMemberIds: [ALEX_ID],
      reviewTagIds: [FOOD_TAG_ID],
    });
  });
});
