import { updateImportDraftRowsResponseSchema } from '@ploutizo/validators';
import type {
  BatchUpdateImportDraftRowsInput,
  BatchUpdateImportDraftRowsResult,
} from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';

export type ImportDraftRowBatchUpdate =
  BatchUpdateImportDraftRowsInput['rows'][number];

export const fetchUpdateImportDraftRows = (
  draftId: string,
  rows: ImportDraftRowBatchUpdate[],
  idempotencyKey?: string
): Promise<BatchUpdateImportDraftRowsResult> =>
  apiFetch(
    `/api/imports/drafts/${draftId}/rows`,
    updateImportDraftRowsResponseSchema,
    {
      method: 'PATCH',
      body: JSON.stringify({ rows }),
      // Absolute field patches replay safely; the key marks one logical
      // drain attempt for observability and future server deduplication.
      ...(idempotencyKey
        ? { headers: { 'Idempotency-Key': idempotencyKey } }
        : null),
    }
  ).then((r) => ({
    rows: r.data,
    refundTargetFacts: r.refundTargetFacts,
  }));
