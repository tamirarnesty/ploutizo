import type { AccountType } from '@ploutizo/types';
import type { ListStatus } from '@/lib/data-access/listStatus';
import type { ReactNode } from 'react';
import type { SelectionFilterConfig } from './transactionFilterConfig';
import type { TransactionDateFilter } from './transactionDateFilter';
import type { TransactionSearch } from './transactionSearch';

export type TransactionFilterAccount = {
  id: string;
  name: string;
  type: AccountType;
};

export type TransactionFilterCategory = {
  id: string;
  name: string;
  icon?: string | null;
};

export type TransactionFilterMember = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  imageUrl?: string | null;
};

export type TransactionFilterTag = {
  id: string;
  name: string;
  colour?: string | null;
};

/** A household list that a filter offers, and how its load went. */
export type TransactionFilterList<T> = {
  items: T[];
  status: ListStatus;
  onRetry: () => void;
};

export type TransactionFilterReferenceData = {
  accounts: TransactionFilterList<TransactionFilterAccount>;
  categories: TransactionFilterList<TransactionFilterCategory>;
  members: TransactionFilterList<TransactionFilterMember>;
  tags: TransactionFilterList<TransactionFilterTag>;
};

export type TransactionFilterOption = {
  value: string;
  label: string;
  icon?: ReactNode;
};

export type UnloadedTransactionFilterList = {
  /** The list as it reads mid-sentence, such as "categories". */
  label: string;
  status: Exclude<ListStatus, 'success'>;
  onRetry: () => void;
};

export type TransactionFilterOptionGroup = {
  key: string;
  label?: string;
  options: TransactionFilterOption[];
  /** Set until the list behind these options loads, to show in its place. */
  unloaded?: UnloadedTransactionFilterList;
};

export type SelectionFilterState = {
  values: string[];
  groups: TransactionFilterOptionGroup[];
  labels: ReadonlyMap<string, string>;
  /** The option to focus once a retry loads the list: its first or, when it's empty, one that is always there. */
  focusAfterRetry?: string;
};

export type TransactionFilterOptions = {
  selections: Record<SelectionFilterConfig['field'], SelectionFilterState>;
  importOptions: TransactionFilterOption[];
  importValue: NonNullable<TransactionSearch['importOutcome']> | undefined;
};

export type TransactionFilterHandlers = {
  /** Resolves once the URL reflects the new selection. */
  onSelectionChange: (
    filter: SelectionFilterConfig,
    values: string[]
  ) => Promise<void>;
  onDateChange: (filter: TransactionDateFilter | null) => void;
  onImportOutcomeChange: (outcome: string | undefined) => void;
};
