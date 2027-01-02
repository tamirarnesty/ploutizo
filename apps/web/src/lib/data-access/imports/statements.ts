import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import {
  dataEnvelope,
  importCardSchema,
  openStatementResultSchema,
  statementImportSchema,
} from '@ploutizo/validators';
import type {
  OpenStatementInput,
  OpenStatementResult,
} from '@ploutizo/validators';
import { apiFetch } from '@/lib/queryClient';

/** Always asked again: someone else may have opened or finished an import. */
export const importCardsQueryOptions = queryOptions({
  queryKey: ['imports', 'cards'],
  queryFn: async ({ signal }) =>
    (
      await apiFetch(
        '/api/imports/cards',
        dataEnvelope(z.array(importCardSchema)),
        { signal }
      )
    ).data,
  staleTime: 0,
});

/** Always asked again, like the cards. */
export const statementImportQueryOptions = (importId: string) =>
  queryOptions({
    queryKey: ['imports', 'statement', importId],
    queryFn: async ({ signal }) =>
      (
        await apiFetch(
          `/api/imports/statements/${importId}`,
          dataEnvelope(statementImportSchema),
          { signal }
        )
      ).data,
    staleTime: 0,
  });

export const openStatement = async (
  input: OpenStatementInput,
  signal: AbortSignal
): Promise<OpenStatementResult> =>
  (
    await apiFetch(
      '/api/imports/statements',
      dataEnvelope(openStatementResultSchema),
      { method: 'POST', body: JSON.stringify(input), signal }
    )
  ).data;
