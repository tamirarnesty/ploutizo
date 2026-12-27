import type { DashboardOverviewCategoryRow } from '@ploutizo/validators';
import { colourTokenVar } from '@/components/colour/colour-token-style';
import { fadedColour } from '@/components/dashboard/dashboardChartColour';
import { formatPreciseCurrency } from '@/components/dashboard/dashboardFormat';

const shareFormatter = new Intl.NumberFormat('en-CA', {
  style: 'percent',
  maximumFractionDigits: 0,
});

export const formatCategoryShare = (shareOfPeriod: number): string =>
  shareFormatter.format(shareOfPeriod);

export const formatCategoryChangeVsPrior = (
  amountCents: number,
  priorAmountCents: number | null
): string | null => {
  if (priorAmountCents === null) {
    return null;
  }
  const delta = amountCents - priorAmountCents;
  if (delta === 0) {
    return 'No change vs prior';
  }
  const formatted = formatPreciseCurrency(Math.abs(delta));
  return delta > 0 ? `+${formatted} vs prior` : `−${formatted} vs prior`;
};

/** A row's paint for each period's bar. */
type SeriesPaint = { current: string; prior: string };

/** One bar group: this period's amount and, when the overview has a prior window, the prior period's. */
export type SpendByCategoryChartRow = {
  /** Stable axis key: the category id, or the synthetic row's kind. */
  key: string;
  label: string;
  /** SVG fills for the row's bars; prior is the current colour, faded. */
  fill: SeriesPaint;
  /** CSS colours for the row's tooltip dots, matching `fill` (a pattern fill has no CSS equivalent). */
  indicator: SeriesPaint;
  current: number;
  prior: number | null;
  /** Null when the row nets to zero or less, as when refunds exceed spend. */
  shareOfPeriod: number | null;
};

/**
 * The aggregate row is a solid neutral from the theme, never a palette colour a category could also use.
 * Uncategorised is the same neutral, hatched, so the two synthetic rows read as neutral yet stay distinct.
 */
export const NEUTRAL_SERIES_COLOUR = 'var(--muted-foreground)';

const solidPaint = (colour: string): SeriesPaint => ({
  current: colour,
  prior: fadedColour(colour),
});

const displayFor = (
  row: DashboardOverviewCategoryRow,
  uncategorisedFill: SeriesPaint
): Pick<SpendByCategoryChartRow, 'key' | 'label' | 'fill' | 'indicator'> => {
  switch (row.kind) {
    case 'category': {
      const paint = solidPaint(colourTokenVar(row.colour));
      return {
        key: row.categoryId,
        label: row.name,
        fill: paint,
        indicator: paint,
      };
    }
    case 'other': {
      const paint = solidPaint(NEUTRAL_SERIES_COLOUR);
      return {
        key: 'other',
        label: 'All other categories',
        fill: paint,
        indicator: paint,
      };
    }
    case 'uncategorised':
      return {
        key: 'uncategorised',
        label: 'Uncategorised',
        fill: uncategorisedFill,
        indicator: solidPaint(NEUTRAL_SERIES_COLOUR),
      };
  }
};

/**
 * `uncategorisedFill` is the chart's hatch patterns, e.g. `url(#id)`, whose ids only the chart knows: one for
 * this period and a faded one for the prior period.
 */
export const toSpendByCategoryChartRows = (
  rows: DashboardOverviewCategoryRow[],
  uncategorisedFill: SeriesPaint
): SpendByCategoryChartRow[] =>
  rows.map((row) => ({
    ...displayFor(row, uncategorisedFill),
    current: row.amountCents,
    prior: row.priorAmountCents,
    shareOfPeriod: row.shareOfPeriod,
  }));

/** The tooltip subtitle: the row's share of spend when it has one and, when there is a prior window, its change. */
export const formatCategorySummary = (row: SpendByCategoryChartRow): string =>
  [
    row.shareOfPeriod === null
      ? null
      : `${formatCategoryShare(row.shareOfPeriod)} of spend`,
    formatCategoryChangeVsPrior(row.current, row.prior),
  ]
    .filter(Boolean)
    .join(' · ');

/** One bar's place within its row, as shares of the row's height, and its corner radius in pixels. */
export type CategoryBar = { start: number; size: number; radius: number };

/** About the plot's height at every screen size; bars are a few percent off their nominal pixels elsewhere. */
const NOMINAL_PLOT_HEIGHT = 180;
const ROW_PADDING = 0.1;
const BAR_GAP = 4;
const PRIOR_BAR_HEIGHT = 6;

/**
 * This period's bar with a thinner prior one under it. Sizes are shares of the row, not pixels, so the server's
 * bars are right at any card height.
 */
export const categoryBarLayout = (
  rowCount: number,
  hasPriorSeries: boolean
): { current: CategoryBar; prior: CategoryBar } => {
  const rowHeight = NOMINAL_PLOT_HEIGHT / rowCount;
  const padding = rowHeight * ROW_PADDING;
  const barSpace = rowHeight - 2 * padding;
  const bar = (top: number, height: number, maxRadius: number) => ({
    start: top / rowHeight,
    size: height / rowHeight,
    radius: Math.min(maxRadius, height / 2),
  });

  const currentHeight = hasPriorSeries ? (barSpace - BAR_GAP) / 2 : barSpace;
  const priorHeight = Math.min(PRIOR_BAR_HEIGHT, currentHeight);
  return {
    current: bar(padding, currentHeight, 4),
    prior: bar(padding + currentHeight + BAR_GAP, priorHeight, 3),
  };
};
