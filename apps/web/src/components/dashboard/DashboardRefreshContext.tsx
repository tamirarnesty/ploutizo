import { createContext, useContext } from 'react';

interface DashboardRefresh {
  onRefresh: () => void;
  /** True while any dashboard data is loading; disables Refresh. */
  isRefreshing: boolean;
}

/** The page's one refresh, for the header and for a failed card's message. */
export const DashboardRefreshContext = createContext<DashboardRefresh | null>(
  null
);

export const useDashboardRefresh = () => {
  const refresh = useContext(DashboardRefreshContext);
  if (!refresh) {
    throw new Error(
      'useDashboardRefresh must be used within DashboardRefreshContext'
    );
  }
  return refresh;
};
