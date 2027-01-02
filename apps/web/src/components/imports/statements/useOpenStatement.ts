import { useEffect, useEffectEvent, useState } from 'react';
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
  /** In a row, since the last answer. */
  const [drops, setDrops] = useState(0);
  const [hasFailed, setHasFailed] = useState(false);

  const { mutate, data, isPending, variables } = useMutation({
    // Otherwise it waits silently while the browser says it is offline.
    networkMode: 'always',
    mutationFn: async (
      accountId: string | undefined
    ): Promise<StatementOutcome> => {
      const problem = await statementFileProblem(file);
      if (problem) return { kind: 'problem', problem };
      const content = await file.text();
      try {
        return await openStatement({
          importId,
          fileName: file.name,
          content,
          accountId,
        });
      } catch (thrown) {
        const refusal = statementErrorProblem(thrown);
        if (refusal) return { kind: 'problem', problem: refusal };
        throw thrown;
      }
    },
    // Also runs for a file that was removed meanwhile: its import shows on its
    // card then, instead of staying open unseen.
    onSuccess: (outcome) => {
      setDrops(0);
      setHasFailed(false);
      if (outcome.kind === 'opened') {
        void queryClient.invalidateQueries(importCardsQueryOptions);
      }
    },
    onError: (thrown) => {
      const isDrop = isConnectionDrop(thrown);
      setDrops((count) => (isDrop ? count + 1 : 0));
      setHasFailed(!isDrop);
    },
  });

  // Given with each send, because that is dropped once the file is removed.
  const send = (accountId: string | undefined = variables) =>
    mutate(accountId, {
      onSuccess: (outcome) => {
        if (outcome.kind === 'opened') onOpened(outcome.importId);
      },
    });
  const sendByItself = useEffectEvent(() => send());

  useEffect(() => sendByItself(), []);

  useEffect(() => {
    if (drops === 0 || isPending) return;
    const timer = setTimeout(() => sendByItself(), retryDelayMs(drops));
    return () => clearTimeout(timer);
  }, [drops, isPending]);

  return {
    outcome: data,
    isReconnecting: drops > 0,
    hasFailed,
    isPending,
    /** Sends it now, to the picked card if there is one. */
    send,
  };
};
