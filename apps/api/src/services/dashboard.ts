import {
  bucketStartsIn,
  dashboardPriorRange,
  dashboardRangeGrain,
} from '@ploutizo/utils/dashboard-period';
import { withOrgDb } from '@ploutizo/db/org';
import type { DashboardRangedShortcut } from '@ploutizo/utils/dashboard-period';
import type {
  DashboardOverviewQuery,
  DashboardOverviewTrendPoint,
  GetDashboardOverviewResponse,
} from '@ploutizo/validators';
import type {
  CalendarDateRange,
  DashboardOverviewGrain,
} from '@ploutizo/types';
import type { OrgContext, OrgDb } from '@ploutizo/db/org';
import {
  fetchNetSpendByBucket,
  fetchNetSpendByCategory,
  fetchSpendDateBounds,
} from '@/data/dashboard';
import { buildOverviewCategories } from '@/services/dashboard-categories';

const fetchAmountsByBucket = async (
  o: OrgDb,
  grain: DashboardOverviewGrain,
  range: Partial<CalendarDateRange>
): Promise<Map<string, number>> => {
  const rows = await fetchNetSpendByBucket(o, grain, range);
  return new Map(rows.map((row) => [row.bucketStart, row.amountCents]));
};

/** Prior buckets map onto current buckets by index; buckets past the prior window's end have no prior amount. */
const buildTrend = (
  range: CalendarDateRange,
  grain: DashboardOverviewGrain,
  amounts: Map<string, number>,
  prior: { range: CalendarDateRange; amounts: Map<string, number> } | null
): DashboardOverviewTrendPoint[] => {
  const priorStarts = prior ? bucketStartsIn(prior.range, grain) : [];
  return bucketStartsIn(range, grain).map((start, index) => {
    const priorStart = priorStarts.at(index);
    return {
      bucketStart: start,
      amountCents: amounts.get(start) ?? 0,
      priorAmountCents:
        prior && priorStart !== undefined
          ? (prior.amounts.get(priorStart) ?? 0)
          : null,
    };
  });
};

const getRangedOverview = async (
  o: OrgDb,
  range: CalendarDateRange,
  shortcut: DashboardRangedShortcut | null
): Promise<GetDashboardOverviewResponse> => {
  const grain = dashboardRangeGrain(range);
  const prior = dashboardPriorRange(range, shortcut);
  const [amounts, priorAmounts, categorySpend, priorCategorySpend] =
    await Promise.all([
      fetchAmountsByBucket(o, grain, range),
      fetchAmountsByBucket(o, grain, prior),
      fetchNetSpendByCategory(o, range),
      fetchNetSpendByCategory(o, prior),
    ]);

  return {
    meta: {
      kind: 'ranged',
      range: { ...range, priorFrom: prior.from, priorTo: prior.to, grain },
    },
    trend: buildTrend(range, grain, amounts, {
      range: prior,
      amounts: priorAmounts,
    }),
    categories: buildOverviewCategories(categorySpend, priorCategorySpend),
  };
};

const getAllTimeOverview = async (
  o: OrgDb
): Promise<GetDashboardOverviewResponse> => {
  const [{ first, last }, amounts, categorySpend] = await Promise.all([
    fetchSpendDateBounds(o),
    fetchAmountsByBucket(o, 'month', {}),
    fetchNetSpendByCategory(o, {}),
  ]);
  if (first === null || last === null) {
    return { meta: { kind: 'all', range: null }, trend: [], categories: [] };
  }

  const range = { from: first, to: last };
  return {
    meta: {
      kind: 'all',
      range: { ...range, priorFrom: null, priorTo: null, grain: 'month' },
    },
    trend: buildTrend(range, 'month', amounts, null),
    categories: buildOverviewCategories(categorySpend, null),
  };
};

export const getDashboardOverview = async (
  ctx: OrgContext,
  query: DashboardOverviewQuery
): Promise<GetDashboardOverviewResponse> => {
  const o = withOrgDb(ctx);
  return query.kind === 'ranged'
    ? getRangedOverview(o, { from: query.from, to: query.to }, query.shortcut)
    : getAllTimeOverview(o);
};
