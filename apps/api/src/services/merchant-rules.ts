import { withOrgDb, withOrgTx } from '@ploutizo/db/org';
import { isValidMerchantRegexPattern } from '@ploutizo/utils/match-merchant-rule';
import type { OrgContext } from '@ploutizo/db/org';
import type {
  createMerchantRuleSchema,
  updateMerchantRuleSchema,
} from '@ploutizo/validators';
import { DomainError, NotFoundError } from '../lib/errors';
import type { z } from 'zod';
import {
  insertMerchantRule,
  listOrgMerchantRules,
  removeMerchantRule,
  reorderOrgMerchantRules,
  updateMerchantRuleRow,
} from '@/data/merchant-rules';

// Moved from routes/merchant-rules.ts — business logic belongs in service
const validateRegex = (matchType: string, pattern: string): void => {
  if (matchType !== 'regex') return;
  if (!isValidMerchantRegexPattern(pattern)) {
    throw new DomainError(
      400,
      'Regular expression is invalid or too long.',
      'INVALID_REGEX'
    );
  }
};

export const reorderMerchantRules = async (
  ctx: OrgContext,
  orderedIds: string[]
) => {
  await withOrgTx(ctx, async (otx) => {
    await reorderOrgMerchantRules(otx, orderedIds);
  });
};

export const listMerchantRules = async (ctx: OrgContext) => {
  return listOrgMerchantRules(withOrgDb(ctx));
};

export const createMerchantRule = async (
  ctx: OrgContext,
  data: z.infer<typeof createMerchantRuleSchema>
) => {
  validateRegex(data.matchType, data.pattern);
  return insertMerchantRule(withOrgDb(ctx), data);
};

export const updateMerchantRule = async (
  id: string,
  ctx: OrgContext,
  data: z.infer<typeof updateMerchantRuleSchema>
) => {
  if (data.pattern !== undefined || data.matchType === 'regex') {
    let matchType = data.matchType;
    let pattern = data.pattern;
    if (matchType === undefined || pattern === undefined) {
      const existing = (await listOrgMerchantRules(withOrgDb(ctx))).find(
        (rule) => rule.id === id
      );
      if (!existing) throw new NotFoundError('Rule not found.');
      matchType ??= existing.matchType;
      pattern ??= existing.pattern;
    }
    validateRegex(matchType, pattern);
  }

  const updated = await updateMerchantRuleRow(withOrgDb(ctx), id, data);
  if (!updated) throw new NotFoundError('Rule not found.');
  return updated;
};

export const deleteMerchantRule = async (id: string, ctx: OrgContext) => {
  const deleted = await removeMerchantRule(withOrgDb(ctx), id);
  if (!deleted) throw new NotFoundError('Rule not found.');
};
