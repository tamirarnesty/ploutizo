import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportDraftRowEvaluation } from '@ploutizo/utils';
import {
  getImportReviewRowEvaluation,
  publishImportReviewEvaluations,
  subscribeImportReviewEvaluations,
} from './importReviewEvaluations';
import { deleteImportDraftReviewRuntime } from './importDraftReviewRuntime';

const evaluation = (
  overrides: Partial<ImportDraftRowEvaluation> = {}
): ImportDraftRowEvaluation => ({
  status: 'ready',
  blockers: [],
  invalidReason: null,
  refundLink: null,
  refundSuggestion: null,
  match: null,
  ...overrides,
});

describe('importReviewEvaluations', () => {
  afterEach(() => {
    deleteImportDraftReviewRuntime('draft_1');
  });

  it('reuses stable evaluation object references when unchanged', () => {
    const draftId = 'draft_1';
    const first = new Map([
      ['row_a', evaluation({ status: 'ready' })],
    ] as const);
    publishImportReviewEvaluations(draftId, first);

    const stable = getImportReviewRowEvaluation(draftId, 'row_a');
    const second = new Map([
      ['row_a', evaluation({ status: 'ready' })],
    ] as const);
    publishImportReviewEvaluations(draftId, second);

    expect(getImportReviewRowEvaluation(draftId, 'row_a')).toBe(stable);
  });

  it('notifies subscribers when a row evaluation changes', () => {
    const draftId = 'draft_1';
    const listener = vi.fn();
    const unsubscribe = subscribeImportReviewEvaluations(draftId, listener);

    publishImportReviewEvaluations(
      draftId,
      new Map([['row_a', evaluation({ status: 'ready' })]])
    );
    publishImportReviewEvaluations(
      draftId,
      new Map([['row_a', evaluation({ status: 'needs_review' })]])
    );

    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});
