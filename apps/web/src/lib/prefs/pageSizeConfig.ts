import { objectKeys } from '@/lib/object-keys';

export const PAGE_SIZE_STORAGE_KEY = 'ploutizo:page-sizes';

export const TABLE_PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100] as const;
export const CARD_BALANCES_PAGE_SIZE_OPTIONS = [3, 5, 10] as const;
export const IMPORT_REVIEW_PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

export type TablePageSize = (typeof TABLE_PAGE_SIZE_OPTIONS)[number];
export type CardBalancesPageSize =
  (typeof CARD_BALANCES_PAGE_SIZE_OPTIONS)[number];
export type ImportReviewPageSize =
  (typeof IMPORT_REVIEW_PAGE_SIZE_OPTIONS)[number];

export const PAGE_SIZE_SCOPES = {
  transactions: {
    defaultSize: 25 as TablePageSize,
    allowedSizes: TABLE_PAGE_SIZE_OPTIONS,
  },
  accounts: {
    defaultSize: 10 as TablePageSize,
    allowedSizes: TABLE_PAGE_SIZE_OPTIONS,
  },
  expenses: {
    defaultSize: 25 as TablePageSize,
    allowedSizes: TABLE_PAGE_SIZE_OPTIONS,
  },
  income: {
    defaultSize: 25 as TablePageSize,
    allowedSizes: TABLE_PAGE_SIZE_OPTIONS,
  },
  'card-balances': {
    defaultSize: 3 as CardBalancesPageSize,
    allowedSizes: CARD_BALANCES_PAGE_SIZE_OPTIONS,
  },
  'import-review': {
    defaultSize: 25 as ImportReviewPageSize,
    allowedSizes: IMPORT_REVIEW_PAGE_SIZE_OPTIONS,
  },
} as const;

export type PageSizeScope = keyof typeof PAGE_SIZE_SCOPES;

export const PAGE_SIZE_SCOPE_IDS = objectKeys(PAGE_SIZE_SCOPES);

export const isAllowedPageSize = (
  scope: PageSizeScope,
  value: number
): value is (typeof PAGE_SIZE_SCOPES)[PageSizeScope]['allowedSizes'][number] =>
  (PAGE_SIZE_SCOPES[scope].allowedSizes as readonly number[]).includes(value);

export const getDefaultPageSize = (scope: PageSizeScope): number =>
  PAGE_SIZE_SCOPES[scope].defaultSize;
