import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportDraftRow } from '@ploutizo/types';
import type { OrgMember } from '@ploutizo/validators';
import {
  formatImportBatchStatusLabel,
  formatImportHistoryTimestamp,
  getImportRowStatusTooltip,
  importBatchStatusVariant,
  prioritizeImportRows,
  resolveImportRowAssigneeMemberIds,
  shouldDefaultExpandImportRow,
} from './importPresentation';

const baseRow = {
  id: 'row_1',
  batchId: 'draft_1',
  rowNumber: 2,
  invalidReason: null,
  rawData: {},
  externalId: null,
  sourceDate: '2026-05-02',
  sourceAmount: '42.18',
  sourceDescription: 'Coffee',
  sourceType: 'expense',
  parsedDate: '2026-05-02',
  parsedAmount: 4218,
  parsedType: 'expense' as const,
  parsedDescription: 'Coffee',
  reviewDate: '2026-05-02',
  reviewAmount: 4218,
  reviewType: 'expense' as const,
  reviewDescription: 'Coffee',
  reviewCategoryId: 'cat_1',
  reviewAssigneeMemberIds: ['member_1'],
  reviewCounterpartAccountId: null,
  reviewRefundOf: null,
  reviewRefundOfBatchRowId: null,
  reviewRefundLinkHint: null,
  reviewMatchedTransactionId: null,
  reviewMatchDismissed: false,
  reviewNotes: null,
  reviewTagIds: [],
  status: 'ready' as const,
  createdAt: '2026-05-20T12:00:00.000Z',
  updatedAt: '2026-05-20T12:00:00.000Z',
} satisfies ImportDraftRow;

const orgMembers = [
  {
    id: 'member_1',
    orgId: 'org_1',
    role: 'admin',
    joinedAt: '2026-01-01T00:00:00.000Z',
    externalId: 'user_1',
    email: 'tamir@example.com',
    firstName: 'Tamir',
    lastName: 'Arnesty',
    imageUrl: null,
  },
  {
    id: 'member_2',
    orgId: 'org_1',
    role: 'admin',
    joinedAt: '2026-01-01T00:00:00.000Z',
    externalId: 'user_2',
    email: 'alex@example.com',
    firstName: 'Alex',
    lastName: 'Smith',
    imageUrl: null,
  },
] satisfies OrgMember[];

describe('importPresentation review helpers', () => {
  it('describes ready rows in the status tooltip', () => {
    expect(getImportRowStatusTooltip(baseRow)).toBe('Ready to import');
  });

  it('lists missing review blockers in the status tooltip', () => {
    expect(
      getImportRowStatusTooltip({
        ...baseRow,
        status: 'needs_review',
        reviewCategoryId: null,
        reviewAssigneeMemberIds: [],
      })
    ).toBe('Needs review: missing category, assignee');
  });

  it('includes invalid reasons in the status tooltip', () => {
    expect(
      getImportRowStatusTooltip({
        ...baseRow,
        status: 'invalid',
        invalidReason: 'Amount must be a positive number.',
      })
    ).toBe('Amount must be a positive number.');
  });

  it('defaults detail rows open when there is review context', () => {
    expect(shouldDefaultExpandImportRow(baseRow)).toBe(false);
    expect(
      shouldDefaultExpandImportRow({
        ...baseRow,
        reviewNotes: 'Needs follow-up',
      })
    ).toBe(true);
    expect(
      shouldDefaultExpandImportRow({
        ...baseRow,
        status: 'needs_review',
      })
    ).toBe(true);
  });

  it('returns selected assignee member ids that still exist in the org', () => {
    expect(
      resolveImportRowAssigneeMemberIds(
        { ...baseRow, reviewAssigneeMemberIds: ['member_1', 'missing'] },
        orgMembers
      )
    ).toEqual(['member_1']);
    expect(
      resolveImportRowAssigneeMemberIds(
        { ...baseRow, reviewAssigneeMemberIds: [] },
        orgMembers
      )
    ).toEqual([]);
  });

  it('describes settlement review without calling it missing', () => {
    expect(
      getImportRowStatusTooltip({
        ...baseRow,
        status: 'needs_review',
        reviewType: 'settlement',
      })
    ).toBe('Needs review: paid from account required');
  });

  it('includes refund_link when evaluator blockers are provided', () => {
    expect(
      getImportRowStatusTooltip(
        {
          ...baseRow,
          status: 'needs_review',
          reviewType: 'refund',
        },
        ['refund_link']
      )
    ).toBe('Needs review: refund link needs review');
  });

  it('explains an unselected exact match without treating it as ready-to-create', () => {
    expect(
      getImportRowStatusTooltip(baseRow, [], {
        candidates: [
          {
            transactionId: 'tx-1',
            kind: 'external_id',
            explanation: 'Exact external ID match on this card.',
          },
        ],
        exactCandidate: {
          transactionId: 'tx-1',
          kind: 'external_id',
          explanation: 'Exact external ID match on this card.',
        },
        advisoryCandidates: [],
        collisionRowIds: [],
        acceptedMatch: null,
        acceptedMatchValid: true,
        issues: [],
      })
    ).toBe(
      'Exact external ID match on this card. Leave unselected to skip, or select to record as matched.'
    );
  });

  it('uses the match blocker for unresolved advisory review copy', () => {
    expect(
      getImportRowStatusTooltip(
        {
          ...baseRow,
          status: 'needs_review',
        },
        ['match']
      )
    ).toBe('Needs review: match needs review');
  });

  it('combines settlement and missing-field blockers in the tooltip', () => {
    expect(
      getImportRowStatusTooltip({
        ...baseRow,
        status: 'needs_review',
        reviewType: 'settlement',
        reviewCategoryId: null,
        reviewAssigneeMemberIds: [],
      })
    ).toBe('Needs review: paid from account required; missing assignee');
  });
});

describe('importPresentation batch status presentation', () => {
  it('formats batch status labels', () => {
    expect(formatImportBatchStatusLabel('draft')).toBe('Draft');
    expect(formatImportBatchStatusLabel('completed')).toBe('Completed');
    expect(formatImportBatchStatusLabel('discarded')).toBe('Discarded');
  });

  it('maps batch status to badge variants', () => {
    expect(importBatchStatusVariant('completed')).toBe('outline');
    expect(importBatchStatusVariant('discarded')).toBe('secondary');
    expect(importBatchStatusVariant('draft')).toBe('secondary');
  });
});

describe('prioritizeImportRows', () => {
  it('moves affected rows to the front in first-seen issue order', () => {
    expect(
      prioritizeImportRows(
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
        ['c', 'a', 'c']
      )
    ).toEqual([{ id: 'c' }, { id: 'a' }, { id: 'b' }, { id: 'd' }]);
  });

  it('keeps original order when no rows are prioritized', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(prioritizeImportRows(rows, [])).toEqual(rows);
    expect(prioritizeImportRows(rows, [])).not.toBe(rows);
  });
});

describe('formatImportHistoryTimestamp', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // The server and the browser run in different zones.
  it.each(['UTC', 'America/Toronto', 'Pacific/Kiritimati'])(
    'writes the time in the zone it is given, running in %s',
    (processZone) => {
      vi.stubEnv('TZ', processZone);

      expect(
        formatImportHistoryTimestamp(
          '2026-05-20T02:30:00.000Z',
          'Pacific/Honolulu'
        )
      ).toBe('May 19, 2026, 4:30 p.m.');
    }
  );
});
