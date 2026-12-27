import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@ploutizo/ui/components/sonner-api';
import { Page } from '@ploutizo/ui/components/page';
import type { OrgMember } from '@ploutizo/validators';
import type { PayToward } from '@/components/dashboard/settleFormSchema';
import type { CardBalanceRowViewModel } from '@/components/dashboard/card-balances/buildCardBalanceViewModels';
import type { CardBalancesSettleClickHandler } from '@/components/dashboard/card-balances/types';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { useGetHouseholdMembers } from '@/lib/data-access/household';
import { useGetDashboardOverview } from '@/lib/data-access/dashboard';
import { useGetSettlements } from '@/lib/data-access/settlements';
import { CardBalancesGrid } from '@/components/dashboard/card-balances/CardBalancesGrid';
import { SpendTrendCard } from '@/components/dashboard/spend-trend/SpendTrendCard';
import { SpendByCategoryCard } from '@/components/dashboard/spend-by-category/SpendByCategoryCard';
import { getCombinedDashboardQueryLiveState } from '@/components/dashboard/dashboardQueryLiveState';
import { useDashboardRecentTransactions } from '@/lib/data-access/transactions/dashboardRecentTransactions';
import { DashboardHeader } from './DashboardHeader';
import { DashboardRefreshContext } from './DashboardRefreshContext';
import { useDashboardSearch } from './useDashboardSearch';
import { SettleDialog } from './SettleDialog';
import { SettlementSummaryPane } from './SettlementSummaryPane';
import { RecentTransactionsCard } from './recent-transactions/RecentTransactionsCard';

const NO_MEMBERS: OrgMember[] = [];
const OUT_OF_DATE_TOAST_ID = 'dashboard-out-of-date';

// Each card's error takes the card's own size, so the cards around it stay put.
const SPEND_TREND_SIZE = 'min-w-0 flex-[2_1_32rem]';
const SPEND_BY_CATEGORY_SIZE = 'min-w-0 flex-[1_1_20rem]';
const CARD_BALANCES_SIZE = 'min-w-0 flex-[3_1_36rem]';
const SETTLEMENT_SIZE = 'min-w-0 flex-[1_1_18rem]';

// All queries fire at top level — no waterfalls (vercel-react-best-practices).
export const Dashboard = () => {
  const {
    periodSelection,
    period,
    today,
    spendTrendMode,
    selectShortcut,
    applyCustomRange,
    selectSpendTrendMode,
  } = useDashboardSearch();
  const overviewQuery = useGetDashboardOverview(period);
  const { refetch: refetchOverview } = overviewQuery;
  const settlementsQuery = useGetSettlements();
  const { data: settlements, refetch: refetchSettlements } = settlementsQuery;
  const membersQuery = useGetHouseholdMembers();
  const { refetch: refetchMembers } = membersQuery;
  const recentTransactionsQuery = useDashboardRecentTransactions();
  const { refetch: refetchRecentTransactions } = recentTransactionsQuery;

  const queries = [
    overviewQuery,
    settlementsQuery,
    membersQuery,
    recentTransactionsQuery,
  ];
  const members = membersQuery.data ?? NO_MEMBERS;
  const isOutOfDate = queries.some((query) => query.isRefetchError);

  const { isBusy: liveSectionsLoading, showError: liveSectionsError } =
    getCombinedDashboardQueryLiveState([settlementsQuery, membersQuery], {
      busyWhileRefetching: false,
    });
  const isRefreshing =
    liveSectionsLoading || queries.some((query) => query.isFetching);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [activeAccount, setActiveAccount] =
    useState<CardBalanceRowViewModel | null>(null);
  const [dialogPayToward, setDialogPayToward] = useState<PayToward | null>(
    null
  );

  const handleSettleClick = useCallback<CardBalancesSettleClickHandler>(
    (account, payToward) => {
      setActiveAccount(account);
      setDialogPayToward(payToward);
      setDialogOpen(true);
    },
    []
  );

  const handleClose = useCallback(() => {
    setDialogOpen(false);
  }, []);

  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const handleRefresh = useCallback(() => {
    void Promise.all([
      refetchOverview(),
      refetchSettlements(),
      refetchMembers(),
      refetchRecentTransactions(),
    ]).then((results) => {
      // A failed refetch keeps cached data on screen, so flag it as out of date.
      if (isOpen.current && results.some((r) => r.isRefetchError)) {
        toast.error('Refresh failed.', {
          id: OUT_OF_DATE_TOAST_ID,
          description: 'The dashboard may be out of date.',
          duration: Infinity,
          closeButton: true,
        });
      }
    });
  }, [
    refetchOverview,
    refetchSettlements,
    refetchMembers,
    refetchRecentTransactions,
  ]);

  // Any later load can bring the data up to date, not only Refresh. Closes on
  // leaving too, as other pages can't tell when that happens.
  useEffect(() => {
    if (!isOutOfDate) return;
    return () => {
      toast.dismiss(OUT_OF_DATE_TOAST_ID);
    };
  }, [isOutOfDate]);

  const refresh = useMemo(
    () => ({ onRefresh: handleRefresh, isRefreshing }),
    [handleRefresh, isRefreshing]
  );

  return (
    <Page>
      <DashboardHeader
        periodSelection={periodSelection}
        period={period}
        onSelectShortcut={selectShortcut}
        onApplyCustomRange={applyCustomRange}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
      />

      {/*
        Flex-wrap, not a fixed grid: each card has a preferred width and grows
        into free space, wrapping to the next line when it no longer fits — so
        cards also reflow when the sidebar opens or closes. Cards on the same
        line stretch to equal height.
      */}
      <DashboardRefreshContext value={refresh}>
        <div className="flex flex-wrap gap-4">
          <AreaBoundary
            label="spend trend"
            className={SPEND_TREND_SIZE}
            resetKey={overviewQuery.data}
          >
            <SpendTrendCard
              className={SPEND_TREND_SIZE}
              query={overviewQuery}
              mode={spendTrendMode}
              onModeChange={selectSpendTrendMode}
              today={today}
            />
          </AreaBoundary>
          <AreaBoundary
            label="spend by category"
            className={SPEND_BY_CATEGORY_SIZE}
            resetKey={overviewQuery.data}
          >
            <SpendByCategoryCard
              className={SPEND_BY_CATEGORY_SIZE}
              query={overviewQuery}
            />
          </AreaBoundary>
          <AreaBoundary
            label="card balances"
            className={CARD_BALANCES_SIZE}
            resetKey={settlements}
          >
            <CardBalancesGrid
              className={CARD_BALANCES_SIZE}
              accounts={settlements?.accounts}
              members={members}
              isLoading={liveSectionsLoading}
              isError={liveSectionsError}
              onSettleClick={handleSettleClick}
            />
          </AreaBoundary>
          <AreaBoundary
            label="the settlement summary"
            className={SETTLEMENT_SIZE}
            resetKey={settlements}
          >
            <SettlementSummaryPane
              className={SETTLEMENT_SIZE}
              accounts={settlements?.accounts}
              isError={liveSectionsError}
              isLoading={liveSectionsLoading}
              members={members}
            />
          </AreaBoundary>
          <AreaBoundary
            label="recent transactions"
            className="flex-none"
            resetKey={recentTransactionsQuery.data}
          >
            <RecentTransactionsCard query={recentTransactionsQuery} />
          </AreaBoundary>
        </div>
      </DashboardRefreshContext>

      <SettleDialog
        open={dialogOpen}
        account={activeAccount}
        initialPayToward={dialogPayToward}
        onClose={handleClose}
      />
    </Page>
  );
};
