type RouteMatchWithSidebar = {
  staticData?: { foldsSidebar?: boolean };
};

/** True when the page asks for the width the sidebar takes. */
export const foldsSidebar = (matches: RouteMatchWithSidebar[]): boolean =>
  matches.some((match) => match.staticData?.foldsSidebar);
