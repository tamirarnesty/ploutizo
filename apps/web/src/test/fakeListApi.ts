/** What each endpoint answers, by path. An unlisted one is an empty list. */
export const fakeListApi = {
  lists: {} as Record<string, unknown>,
  failing: new Set<string>(),
};

/** Stands in for `apiFetch` through `vi.mock`, so the real queries run. */
export const fetchFakeList = async (path: string) => {
  const list = path.split('?')[0];
  // Long enough for the loading state to render, as it does for a member.
  await new Promise((resolve) => setTimeout(resolve, 20));
  if (fakeListApi.failing.has(list)) throw new Error(`${list} failed`);
  return { data: fakeListApi.lists[list] ?? [] };
};
