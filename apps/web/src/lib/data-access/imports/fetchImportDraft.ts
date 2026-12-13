import { dataEnvelope, importDraftSchema } from '@ploutizo/validators';
import type { ImportDraft } from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';

/** GET one draft. The rows collection queryFn fans the response into session collections. */
export const fetchImportDraft = async (
  id: string,
  signal?: AbortSignal
): Promise<ImportDraft> => {
  const r = await apiFetch(
    `/api/imports/drafts/${id}`,
    dataEnvelope(importDraftSchema),
    { signal }
  );
  return r.data;
};
