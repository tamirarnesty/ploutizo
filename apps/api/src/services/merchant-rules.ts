import { db } from '@ploutizo/db';
import { legacyOrgDb } from '@ploutizo/db/org';
import { isValidMerchantRegexPattern } from '@ploutizo/utils/match-merchant-rule';
import type {
  createMerchantRuleSchema,
  updateMerchantRuleSchema,
} from '@ploutizo/validators';
import { DomainError, NotFoundError } from '../lib/errors';
import type { z } from 'zod';
import * as merchantRules from '@/data/merchant-rules';

// Moved from routes/merchant-rules.ts per D-06 — business logic belongs in service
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
  orgId: string,
  orderedIds: string[]
) => {
  await db.transaction(async (tx) => {
    await merchantRules.reorder(legacyOrgDb(orgId, tx), orderedIds);
  });
};

export const listMerchantRules = async (orgId: string) => {
  return merchantRules.list(legacyOrgDb(orgId));
};

export const createMerchantRule = async (
  orgId: string,
  data: z.infer<typeof createMerchantRuleSchema>
) => {
  validateRegex(data.matchType, data.pattern);
  return merchantRules.insert(legacyOrgDb(orgId), data);
};

export const updateMerchantRule = async (
  id: string,
  orgId: string,
  data: z.infer<typeof updateMerchantRuleSchema>
) => {
  if (data.pattern !== undefined || data.matchType === 'regex') {
    let matchType = data.matchType;
    let pattern = data.pattern;
    if (matchType === undefined || pattern === undefined) {
      const existing = (await merchantRules.list(legacyOrgDb(orgId))).find(
        (rule) => rule.id === id
      );
      if (!existing) throw new NotFoundError('Rule not found.');
      matchType ??= existing.matchType;
      pattern ??= existing.pattern;
    }
    validateRegex(matchType, pattern);
  }

  const updated = await merchantRules.update(legacyOrgDb(orgId), id, data);
  if (!updated) throw new NotFoundError('Rule not found.');
  return updated;
};

export const deleteMerchantRule = async (id: string, orgId: string) => {
  const deleted = await merchantRules.remove(legacyOrgDb(orgId), id);
  if (!deleted) throw new NotFoundError('Rule not found.');
};
