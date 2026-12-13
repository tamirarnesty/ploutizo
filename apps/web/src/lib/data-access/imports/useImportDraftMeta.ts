import { useMemo } from 'react';
import { useLiveQuery } from '@tanstack/react-db';
import { getImportDraftMetaCollection } from './importDraftSessionCollections';
import type { ImportDraftMeta } from './toImportDraftMeta';

/** Draft meta from the session collection populated by the rows sync fan-out. */
export const useImportDraftMeta = (
  draftId: string
): ImportDraftMeta | undefined => {
  const collection = useMemo(
    () => getImportDraftMetaCollection(draftId),
    [draftId]
  );
  const live = useLiveQuery({
    query: (q) => q.from({ meta: collection }).findOne(),
  });
  return live.data;
};
