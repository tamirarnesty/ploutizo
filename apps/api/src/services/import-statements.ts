import { importLineGroup } from '@ploutizo/utils';
import { resolveReviewedImportValues } from '@ploutizo/utils/reviewed-import-values';
import { withOrgDb } from '@ploutizo/db/org';
import type { OrgContext, OrgDb } from '@ploutizo/db/org';
import type {
  ImportCard,
  OpenStatementInput,
  OpenStatementResult,
  StatementImport,
} from '@ploutizo/validators';
import type { ParsedImport } from '@/lib/imports/parse';
import {
  fetchActiveDraftByAccount,
  fetchImportBatchSummaryById,
  listAccountsUsingLayout,
  listActiveImportDraftSummaries,
  listDraftRowsForBatches,
  listImportTargetAccounts,
  listImportedUpToByAccount,
} from '@/data/imports';
import { toImportTargetAccount } from '@/lib/accounts/accountResponse';
import { NotFoundError } from '@/lib/errors';
import { readStatement } from '@/lib/imports/parse';
import {
  loadDraftEvaluationContext,
  toImportDraftPersistedRow,
} from '@/services/import-draft-view';
import { getImportDraft, insertImportDraft } from '@/services/imports';

type Card = Awaited<ReturnType<typeof listImportTargetAccounts>>[number];

/**
 * The card a file belongs to: the one its card number names, or the only one
 * its layout has gone to. Null when a person has to say.
 */
const findCard = async (
  o: OrgDb,
  cards: readonly Card[],
  { cardLastFours, contentProfileId }: ParsedImport
): Promise<Card | null> => {
  const named = cards.filter(
    ({ lastFour }) => lastFour && cardLastFours.includes(lastFour)
  );
  if (named.length > 0) return named.length === 1 ? named[0] : null;
  if (!contentProfileId) return null;

  const used = await listAccountsUsingLayout(o, contentProfileId);
  if (used.length !== 1) return null;
  // A card with another number is not the one in the file.
  if (cardLastFours.length > 0 && used[0].lastFour) return null;
  return cards.find(({ id }) => id === used[0].id) ?? null;
};

/** Open an import from a statement file, or say what is in the way. */
export const openStatement = async (
  ctx: OrgContext,
  { importId, fileName, content, accountId }: OpenStatementInput
): Promise<OpenStatementResult> => {
  const parsed = readStatement(content);
  if (parsed.kind !== 'parsed') return { kind: parsed.kind };

  const o = withOrgDb(ctx);
  const cards = await listImportTargetAccounts(o);
  const card = accountId
    ? cards.find(({ id }) => id === accountId)
    : await findCard(o, cards, parsed);
  if (!card) {
    if (accountId) throw new NotFoundError('Import target account not found.');
    return { kind: 'card_needed', cardLastFours: parsed.cardLastFours };
  }

  const openImport = await fetchActiveDraftByAccount(o, card.id);
  const draftId =
    openImport?.id ??
    (
      await insertImportDraft(ctx, {
        id: importId,
        accountId: card.id,
        fileName,
        parsed,
      })
    ).draftId;
  return draftId === importId
    ? { kind: 'opened', importId }
    : { kind: 'card_busy', importId: draftId, cardName: card.name };
};

const dateSpan = (
  dates: readonly string[]
): { from: string; to: string } | null => {
  const sorted = [...dates].sort();
  const to = sorted.at(-1);
  return to === undefined ? null : { from: sorted[0], to };
};

/** Every card, the date it is up to, and the imports open on it. */
export const listImportCards = async (
  ctx: OrgContext
): Promise<ImportCard[]> => {
  const o = withOrgDb(ctx);
  const [cards, upToByAccount, openImports] = await Promise.all([
    listImportTargetAccounts(o),
    listImportedUpToByAccount(o),
    listActiveImportDraftSummaries(o),
  ]);
  const rows = await listDraftRowsForBatches(
    o,
    openImports.map(({ id }) => id)
  );

  return Promise.all(
    cards.map(async (card) => ({
      ...toImportTargetAccount(card),
      upTo: upToByAccount.get(card.id) ?? null,
      openImports: await Promise.all(
        openImports
          .filter(({ accountId }) => accountId === card.id)
          .map(async ({ id }) => {
            const lines = rows.filter(({ batchId }) => batchId === id);
            const { evaluations } = await loadDraftEvaluationContext(
              o,
              card.id,
              lines
            );
            const groups = [...evaluations.values()].map(importLineGroup);
            return {
              id,
              dates: dateSpan(
                lines.flatMap(
                  (line) =>
                    resolveReviewedImportValues(toImportDraftPersistedRow(line))
                      .date ?? []
                )
              ),
              needsAttentionCount: groups.filter(
                (group) => group === 'needs_attention'
              ).length,
              readyCount: groups.filter((group) => group === 'ready').length,
            };
          })
      ),
    }))
  );
};

/** An import with its lines, or only that its lines are already added. */
export const getStatementImport = async (
  ctx: OrgContext,
  importId: string
): Promise<StatementImport> => {
  const summary = await fetchImportBatchSummaryById(withOrgDb(ctx), importId);
  if (summary?.status === 'completed') return { status: 'added' };
  return { status: 'open', draft: await getImportDraft(ctx, importId) };
};
