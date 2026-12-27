/** What the review context holds once every list has loaded. */
export const loadedLists = {
  accountsStatus: 'success',
  refetchAccounts: () => {},
  categoriesStatus: 'success',
  refetchCategories: () => {},
  membersStatus: 'success',
  refetchMembers: () => {},
} as const;
