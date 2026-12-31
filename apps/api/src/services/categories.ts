import { withOrgDb, withOrgTx } from '@ploutizo/db/org';
import type { OrgContext } from '@ploutizo/db/org';
import type {
  createCategorySchema,
  updateCategorySchema,
} from '@ploutizo/validators';
import { NotFoundError } from '../lib/errors';
import type { z } from 'zod';
import {
  archiveCategory,
  insertCategory,
  listOrgCategories,
  reorderOrgCategories,
  restoreCategory,
  updateCategoryRow,
} from '@/data/categories';

export const reorderCategories = async (
  ctx: OrgContext,
  orderedIds: string[]
) => {
  await withOrgTx(ctx, async (otx) => {
    await reorderOrgCategories(otx, orderedIds);
  });
};

export const listCategories = async (
  ctx: OrgContext,
  options?: { includeArchived?: boolean }
) => {
  return listOrgCategories(withOrgDb(ctx), options);
};

export const createCategory = async (
  ctx: OrgContext,
  data: z.infer<typeof createCategorySchema>
) => {
  return insertCategory(withOrgDb(ctx), data);
};

export const updateCategory = async (
  id: string,
  ctx: OrgContext,
  data: z.infer<typeof updateCategorySchema>
) => {
  const updated = await updateCategoryRow(withOrgDb(ctx), id, data);
  if (!updated) throw new NotFoundError('Category not found.');
  return updated;
};

export const archiveCategoryById = async (id: string, ctx: OrgContext) => {
  const updated = await archiveCategory(withOrgDb(ctx), id);
  if (!updated) throw new NotFoundError('Category not found.');
  return updated;
};

export const restoreCategoryById = async (id: string, ctx: OrgContext) => {
  const updated = await restoreCategory(withOrgDb(ctx), id);
  if (!updated) {
    throw new NotFoundError('Category not found or already active.');
  }
  return updated;
};
