import { MERCHANT_MATCH_TYPE_VALUES } from '@ploutizo/types';
import { z } from 'zod';
import { isoTimestampSchema } from './shared';

export const createMerchantRuleSchema = z.object({
  pattern: z.string().min(1, 'Enter the text to match.'),
  matchType: z.enum(MERCHANT_MATCH_TYPE_VALUES),
  renameTo: z.string().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  priority: z.number().int().optional().default(100),
});
export const updateMerchantRuleSchema = createMerchantRuleSchema.partial();

export type CreateMerchantRuleInput = z.infer<typeof createMerchantRuleSchema>;
export type UpdateMerchantRuleInput = z.infer<typeof updateMerchantRuleSchema>;

// RuleFormSchema — API schema minus assigneeId and priority (set server-side)
// categoryId is z.string().uuid().nullable().optional() — null means no category
export const RuleFormSchema = createMerchantRuleSchema
  .omit({ assigneeId: true, priority: true })
  .extend({
    pattern: z.string().min(1, 'Enter the text to match.'),
  });
export type RuleForm = z.infer<typeof RuleFormSchema>;

/** `GET /api/merchant-rules` row and the body of every rule write. */
export const merchantRuleSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  pattern: z.string(),
  matchType: z.enum(MERCHANT_MATCH_TYPE_VALUES),
  renameTo: z.string().nullable(),
  categoryId: z.string().nullable(),
  assigneeId: z.string().nullable(),
  priority: z.number().int(),
  createdAt: isoTimestampSchema,
});

export type MerchantRule = z.infer<typeof merchantRuleSchema>;
