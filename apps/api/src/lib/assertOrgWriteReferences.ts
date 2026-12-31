import type { OrgDb } from '@ploutizo/db/org';
import { NotFoundError } from '@/lib/errors';
import { categoryExistsInOrg } from '@/data/categories';
import { allOrgMembersInOrg } from '@/data/org-members';
import { allTagsInOrg } from '@/data/tags';

export interface OrgWriteReferences {
  categoryId?: string | null;
  tagIds?: string[];
  memberIds?: string[];
}

export const assertOrgWriteReferences = async (
  o: OrgDb,
  refs: OrgWriteReferences
): Promise<void> => {
  await Promise.all([
    refs.categoryId
      ? categoryExistsInOrg(o, refs.categoryId).then((ok) => {
          if (!ok) throw new NotFoundError('Category not found');
        })
      : Promise.resolve(),
    refs.tagIds && refs.tagIds.length > 0
      ? allTagsInOrg(o, refs.tagIds).then((ok) => {
          if (!ok) throw new NotFoundError('Tag not found');
        })
      : Promise.resolve(),
    refs.memberIds && refs.memberIds.length > 0
      ? allOrgMembersInOrg(o, refs.memberIds).then((ok) => {
          if (!ok)
            throw new NotFoundError('Member not found in this household');
        })
      : Promise.resolve(),
  ]);
};
