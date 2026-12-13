import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeImportDraft,
  makeImportDraftRow,
} from '@/components/imports/test-fixtures/importDraft';
import { getActiveQueryClient } from '@/lib/access/working-set-registry';
import { setImportDraftSelection } from './setImportDraftSelection';
import {
  endImportDraftRowsCollections,
  getImportDraftRowsCollection,
} from './getImportDraftRowsCollection';
import { applyImportDraftSnapshot } from './importDraftSessionCollections';
import { importDraftQueryKey } from './queryKeys';
import {
  resolveImportContinueRowIds,
  resolveImportContinueRows,
} from './resolveImportContinueRowIds';
import { fetchImportDraft } from './fetchImportDraft';

vi.mock('./fetchImportDraft', () => ({
  fetchImportDraft: vi.fn(),
}));

const draft = makeImportDraft({
  id: 'draft_continue_rows',
  rows: [
    makeImportDraftRow({
      id: 'row_selected',
      selectedForImport: true,
    }),
    makeImportDraftRow({
      id: 'row_unselected',
      rowNumber: 2,
      selectedForImport: false,
    }),
  ],
});

describe('resolveImportContinueRowIds', () => {
  beforeEach(() => {
    getActiveQueryClient().clear();
    vi.mocked(fetchImportDraft).mockResolvedValue(draft);
    getActiveQueryClient().setQueryData(importDraftQueryKey(draft.id), draft);
    applyImportDraftSnapshot(draft.id, draft);
  });

  afterEach(async () => {
    await endImportDraftRowsCollections();
    getActiveQueryClient().clear();
  });

  it('reads selection from the working copy when the collection is hydrated', async () => {
    const collection = getImportDraftRowsCollection(draft.id);
    await collection.preload();

    // Hydrated rows are plain rows: RC virtual props stripped, fields intact.
    const hydrated = resolveImportContinueRows(draft.id, []);
    expect(hydrated).toEqual(draft.rows);
    for (const row of hydrated) {
      expect(row).not.toHaveProperty('$hasPendingWrites');
      expect(row).not.toHaveProperty('$origin');
      expect(row).not.toHaveProperty('$key');
      expect(row).not.toHaveProperty('$collectionId');
    }

    setImportDraftSelection(draft.id, ['row_selected'], false);
    setImportDraftSelection(draft.id, ['row_unselected'], true);

    expect(resolveImportContinueRowIds(draft.id, draft.rows)).toEqual([
      'row_unselected',
    ]);
  });

  it('falls back to rendered rows when the collection is empty', () => {
    // Unseeded draft: creating the collection starts a fetch that cannot
    // materialize rows synchronously, so the fallback path is exercised.
    vi.mocked(fetchImportDraft).mockRejectedValue(new Error('offline'));
    expect(resolveImportContinueRows('draft_never_loaded', draft.rows)).toEqual(
      draft.rows
    );
    expect(
      resolveImportContinueRowIds('draft_never_loaded', draft.rows)
    ).toEqual(['row_selected']);
  });
});
