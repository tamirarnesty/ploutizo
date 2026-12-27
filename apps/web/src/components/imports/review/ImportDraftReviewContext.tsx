import { createContext, useContext, useMemo } from 'react';
import type { ImportDraftRowEvaluation } from '@ploutizo/utils';
import type {
  Account,
  Category,
  OrgMember,
  UpdateImportDraftRowInput,
} from '@ploutizo/validators';
import type { ListStatus } from '@/lib/data-access/listStatus';
import { useImportReviewRowEvaluation } from '@/lib/data-access/imports/importReviewEvaluations';
import type { ReactNode } from 'react';

interface ImportDraftReviewContextValue {
  draftId: string;
  cardAccountId: string;
  accounts: readonly Account[];
  accountsStatus: ListStatus;
  refetchAccounts: () => void;
  categories: Category[];
  categoriesStatus: ListStatus;
  refetchCategories: () => void;
  orgMembers: OrgMember[];
  membersStatus: ListStatus;
  refetchMembers: () => void;
  updateRow: (rowId: string, patch: UpdateImportDraftRowInput) => void;
}

const ImportDraftReviewContext =
  createContext<ImportDraftReviewContextValue | null>(null);

interface ImportDraftReviewProviderProps {
  draftId: string;
  cardAccountId: string;
  accounts: readonly Account[];
  accountsStatus?: ListStatus;
  refetchAccounts?: () => void;
  categories: Category[];
  categoriesStatus?: ListStatus;
  refetchCategories?: () => void;
  orgMembers: OrgMember[];
  membersStatus?: ListStatus;
  refetchMembers?: () => void;
  updateRow: (rowId: string, patch: UpdateImportDraftRowInput) => void;
  children: ReactNode;
}

const noopRefetch = () => {};

export const ImportDraftReviewProvider = ({
  draftId,
  cardAccountId,
  accounts,
  accountsStatus = 'success',
  refetchAccounts = noopRefetch,
  categories,
  categoriesStatus = 'success',
  refetchCategories = noopRefetch,
  orgMembers,
  membersStatus = 'success',
  refetchMembers = noopRefetch,
  updateRow,
  children,
}: ImportDraftReviewProviderProps) => {
  const value = useMemo(
    () => ({
      draftId,
      cardAccountId,
      accounts,
      accountsStatus,
      refetchAccounts,
      categories,
      categoriesStatus,
      refetchCategories,
      orgMembers,
      membersStatus,
      refetchMembers,
      updateRow,
    }),
    [
      draftId,
      cardAccountId,
      accounts,
      accountsStatus,
      refetchAccounts,
      categories,
      categoriesStatus,
      refetchCategories,
      orgMembers,
      membersStatus,
      refetchMembers,
      updateRow,
    ]
  );

  return (
    <ImportDraftReviewContext.Provider value={value}>
      {children}
    </ImportDraftReviewContext.Provider>
  );
};

export const useOptionalImportDraftReviewContext = () =>
  useContext(ImportDraftReviewContext);

export const useImportDraftReviewContext = () => {
  const context = useOptionalImportDraftReviewContext();
  if (!context) {
    throw new Error(
      'useImportDraftReviewContext must be used within ImportDraftReviewProvider'
    );
  }
  return context;
};

export const useImportDraftRowEvaluation = (
  rowId: string
): ImportDraftRowEvaluation | null => {
  const { draftId } = useImportDraftReviewContext();
  return useImportReviewRowEvaluation(draftId, rowId);
};
