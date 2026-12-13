import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { createImportDraftResponseSchema } from '@ploutizo/validators';
import type { CreateImportDraftInput } from '@ploutizo/validators';
import { useHouseholdMutation } from '@/lib/data-access/useHouseholdQuery';
import { apiFetch } from '@/lib/queryClient';
import { applyImportDraftSnapshot } from './importDraftSessionCollections';
import { importHistoryQueryKey } from './queryKeys';

export const useCreateImportDraft = () => {
  const qc = useQueryClient();
  return useHouseholdMutation({
    mutationFn: (body: CreateImportDraftInput) =>
      apiFetch('/api/imports/drafts', createImportDraftResponseSchema, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: (response) => {
      if (response.kind === 'mapping_required') return;
      // Fan the created draft into session collections before review
      // navigation; the rows loader re-fetches and re-applies idempotently.
      applyImportDraftSnapshot(response.data.id, response.data);
      void qc.invalidateQueries({ queryKey: importHistoryQueryKey });
      if (response.meta.reusedExisting) {
        toast.info('Resumed existing draft for this card.');
      } else {
        toast.success('CSV uploaded.');
      }
    },
  });
};
