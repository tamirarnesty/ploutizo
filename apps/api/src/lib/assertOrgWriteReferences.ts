import { legacyOrgDb } from '@ploutizo/db/org';
import type { Transaction } from '@ploutizo/db';
import { NotFoundError } from '@/lib/errors';
import * as categories from '@/data/categories';
import * as orgMembers from '@/data/org-members';
import * as tags from '@/data/tags';

export interface OrgWriteReferences {
  categoryId?: string | null;
  tagIds?: string[];
  memberIds?: string[];
}

export const assertOrgWriteReferences = async (
  orgId: string,
  refs: OrgWriteReferences,
  tx?: Transaction
): Promise<void> => {
  const o = legacyOrgDb(orgId, tx);
  await Promise.all([
    refs.categoryId
      ? categories.categoryExistsInOrg(o, refs.categoryId).then((ok) => {
          if (!ok) throw new NotFoundError('Category not found');
        })
      : Promise.resolve(),
    refs.tagIds && refs.tagIds.length > 0
      ? tags.allTagsInOrg(o, refs.tagIds).then((ok) => {
          if (!ok) throw new NotFoundError('Tag not found');
        })
      : Promise.resolve(),
    refs.memberIds && refs.memberIds.length > 0
      ? orgMembers.allMembersInOrg(o, refs.memberIds).then((ok) => {
          if (!ok)
            throw new NotFoundError('Member not found in this household');
        })
      : Promise.resolve(),
  ]);
};
