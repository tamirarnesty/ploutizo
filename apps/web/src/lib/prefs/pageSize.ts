import {
  readCookie,
  useCookie,
  writeCookie,
} from '@/lib/cookies/persistent-cookie';

export const TABLE_PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100] as const;
export const CARD_BALANCES_PAGE_SIZE_OPTIONS = [3, 5, 10] as const;
export const IMPORT_REVIEW_PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

const PAGE_SIZE_SCOPES = {
  transactions: { defaultSize: 25, allowedSizes: TABLE_PAGE_SIZE_OPTIONS },
  accounts: { defaultSize: 10, allowedSizes: TABLE_PAGE_SIZE_OPTIONS },
  'card-balances': {
    defaultSize: 3,
    allowedSizes: CARD_BALANCES_PAGE_SIZE_OPTIONS,
  },
  'import-review': {
    defaultSize: 25,
    allowedSizes: IMPORT_REVIEW_PAGE_SIZE_OPTIONS,
  },
} as const;

export type PageSizeScope = keyof typeof PAGE_SIZE_SCOPES;

const cookieName = (scope: PageSizeScope) => `page_size_${scope}`;

const isAllowedPageSize = (scope: PageSizeScope, size: number) =>
  (PAGE_SIZE_SCOPES[scope].allowedSizes as readonly number[]).includes(size);

const pageSizeFrom = (
  scope: PageSizeScope,
  value: string | undefined
): number => {
  const size = Number(value);
  return isAllowedPageSize(scope, size)
    ? size
    : PAGE_SIZE_SCOPES[scope].defaultSize;
};

export const readPageSize = (scope: PageSizeScope) =>
  pageSizeFrom(scope, readCookie(cookieName(scope)));

export const usePageSize = (scope: PageSizeScope) =>
  pageSizeFrom(scope, useCookie(cookieName(scope)));

export const persistPageSize = (scope: PageSizeScope, size: number) => {
  if (isAllowedPageSize(scope, size)) {
    writeCookie(cookieName(scope), String(size));
  }
};
