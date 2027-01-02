import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { OpenStatementResult } from '@ploutizo/validators';
import {
  importCardsQueryOptions,
  openStatement,
} from '@/lib/data-access/imports';
import {
  isConnectionDrop,
  statementErrorProblem,
  statementFileProblem,
} from './statementFile';

/** 1, 2, 4 seconds and so on, up to 30 apart. */
const retryDelayMs = (drops: number) =>
  Math.min(1000 * 2 ** (drops - 1), 30_000);

/** What came of a file: the server's answer, or why it was never sent. */
export type StatementOutcome =
  OpenStatementResult | { kind: 'problem'; problem: string };

/**
 * Sends a file as soon as it is chosen. While the connection is down it sends
 * it again by itself, and the import's id stays the same, so an answer that got
 * lost doesn't open it twice.
 */
export const useOpenStatement = (
  file: File,
  onOpened: (importId: string) => void
) => {
  const queryClient = useQueryClient();
  const [importId] = useState(() => crypto.randomUUID());
  const [drops, setDrops] = useState(0);
  const abort = useRef<AbortController | null>(null);

  const { mutate, data, isError, error, isPending, variables } = useMutation({
    // Otherwise it waits silently while the browser says it is offline.
    networkMode: 'always',
    mutationFn: async (
      accountId: string | undefined
    ): Promise<StatementOutcome> => {
      const { signal } = (abort.current = new AbortController());
      const problem = await statementFileProblem(file);
      if (problem) return { kind: 'problem', problem };
      const content = await file.text();
      try {
        return await openStatement(
          { importId, fileName: file.name, content, accountId },
          signal
        );
      } catch (thrown) {
        const refusal = statementErrorProblem(thrown);
        if (refusal) return { kind: 'problem', problem: refusal };
        throw thrown;
      }
    },
    onSuccess: (outcome) => {
      if (outcome.kind !== 'opened') return;
      void queryClient.invalidateQueries(importCardsQueryOptions);
      onOpened(outcome.importId);
    },
    onError: (thrown) => {
      if (isConnectionDrop(thrown)) setDrops((count) => count + 1);
    },
  });

  useEffect(() => {
    mutate(undefined);
    // Gone from the page, so nobody is waiting for the grid.
    return () => abort.current?.abort();
  }, [mutate]);

  const isDropped = isError && isConnectionDrop(error);
  useEffect(() => {
    if (!isDropped) return;
    const timer = setTimeout(() => mutate(variables), retryDelayMs(drops));
    return () => clearTimeout(timer);
  }, [isDropped, drops, mutate, variables]);

  return {
    outcome: data,
    isReconnecting: isDropped || (drops > 0 && isPending),
    hasFailed: isError && !isDropped,
    isPending,
    /** Sends it now, to the picked card if there is one. */
    send: (accountId: string | undefined = variables) => mutate(accountId),
  };
};
