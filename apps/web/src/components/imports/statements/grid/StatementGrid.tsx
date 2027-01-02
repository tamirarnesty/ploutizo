import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTable } from '@tanstack/react-table';
import {
  DataGrid,
  DataGridContainer,
} from '@ploutizo/ui/components/reui/data-grid/data-grid';
import { Button } from '@ploutizo/ui/components/button';
import { dataGridFeatures } from '@ploutizo/ui/components/reui/data-grid/data-grid-features';
import { DataGridScrollArea } from '@ploutizo/ui/components/reui/data-grid/data-grid-scroll-area';
import { DataGridTable } from '@ploutizo/ui/components/reui/data-grid/data-grid-table';
import { DataGridTableVirtual } from '@ploutizo/ui/components/reui/data-grid/data-grid-table-virtual';
import { cn } from '@ploutizo/ui/lib/utils';
import { formatCurrency } from '@ploutizo/utils/currency';
import {
  VIEWPORT_FILLED_DATA_GRID_CONTAINER_CLASSNAME,
  VIEWPORT_FILLED_DATA_GRID_SCROLL_AREA_CLASSNAME,
} from '@/components/data-grid/dataGridSharedLayout';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  GROUP_LABELS,
  STATEMENT_COLUMNS,
  statementColumnVisibility,
} from './statementGridColumns';
import { sumStatementLines } from './statementLines';
import type { ExpandedState, SortingState } from '@tanstack/react-table';
import type { StatementLine, StatementLineGroup } from './statementLines';

// Matched starts folded. Nothing opens or folds unless someone asks.
const OPEN_AT_FIRST: ExpandedState = {
  'group:needs_attention': true,
  'group:ready': true,
};

const GROUP_ORDER = Object.keys(GROUP_LABELS);
const GROUPING = ['group'];
const SKELETON_ROWS = { pageIndex: 0, pageSize: 12 };
const NO_LINES: readonly StatementLine[] = [];

const StatementTotals = ({
  lines,
  total,
}: {
  /** What the search found, or every line without one. */
  lines: readonly StatementLine[];
  total: number;
}) => {
  const totals = [
    { label: 'Refunds', amount: sumStatementLines(lines, 'refund') },
    { label: 'Settlements', amount: sumStatementLines(lines, 'settlement') },
    { label: 'Expenses', amount: sumStatementLines(lines, 'expense') },
  ];
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t px-3 py-2.5 text-sm text-muted-foreground max-md:text-xs">
      <span role="status">
        {lines.length === total ? total : `${lines.length} of ${total}`}{' '}
        {total === 1 ? 'line' : 'lines'}
      </span>
      <dl className="flex flex-wrap gap-x-3 gap-y-1 md:gap-x-5">
        {totals.map(({ label, amount }) => (
          <div key={label} className="flex gap-1.5">
            <dt>{label}</dt>
            <dd className="font-semibold text-foreground tabular-nums">
              {formatCurrency(amount)}
            </dd>
          </div>
        ))}
      </dl>
    </footer>
  );
};

/** A group's name, its lines and what its expenses come to. Folds the group. */
const GroupHeading = ({
  group,
  lines,
  isOpen,
  onToggle,
}: {
  group: StatementLineGroup;
  lines: readonly StatementLine[];
  isOpen: boolean;
  onToggle: () => void;
}) => {
  const spent = sumStatementLines(lines, 'expense');
  return (
    <div className="flex items-center justify-between gap-3">
      <Button
        type="button"
        variant="ghost"
        aria-expanded={isOpen}
        className="-ms-2 px-2 font-semibold max-md:h-11"
        onClick={onToggle}
      >
        <ChevronRight
          className={cn('transition-transform', isOpen && 'rotate-90')}
          aria-hidden="true"
        />
        {GROUP_LABELS[group]}
        <span className="font-normal text-muted-foreground">
          {lines.length}
        </span>
      </Button>
      {spent > 0 ? (
        <span className="text-muted-foreground tabular-nums">
          Expenses {formatCurrency(spent)}
        </span>
      ) : null}
    </div>
  );
};

/** In the description, the bank's own wording and the note. */
const matchesSearch = (
  {
    original: { description, bankDescription, note },
  }: { original: StatementLine },
  _columnId: string,
  search: string
) =>
  [description, bankDescription, note].some((text) =>
    text?.toLowerCase().includes(search.toLowerCase())
  );

/** A note or a group heading makes a row taller than the estimate. */
const rowHeight = (row: Element) => row.getBoundingClientRect().height;

interface StatementGridProps {
  /** Undefined while the import loads. */
  lines: readonly StatementLine[] | undefined;
  search: string;
}

/** An import's lines in their groups: a sheet, or on a phone a list. */
export const StatementGrid = ({
  lines = NO_LINES,
  search,
}: StatementGridProps) => {
  const isLoading = lines === NO_LINES;
  const isMobile = useIsMobile();
  const [expanded, setExpanded] = useState<ExpandedState>(OPEN_AT_FIRST);
  const [sorting, setSorting] = useState<SortingState>([]);
  const globalFilter = search.trim();

  // Groups stand in the order their first line does.
  const data = useMemo(
    () =>
      [...lines].sort(
        (a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)
      ),
    [lines]
  );

  const table = useTable({
    features: dataGridFeatures,
    data,
    columns: STATEMENT_COLUMNS,
    getRowId: (line) => line.id,
    globalFilterFn: matchesSearch,
    // It looks at the whole line, so one column is enough.
    getColumnCanGlobalFilter: ({ id }) => id === 'group',
    manualPagination: true,
    enableMultiSort: false,
    autoResetExpanded: false,
    state: {
      grouping: GROUPING,
      columnVisibility: statementColumnVisibility(isMobile),
      pagination: SKELETON_ROWS,
      expanded,
      globalFilter,
      sorting,
    },
    onExpandedChange: setExpanded,
    onSortingChange: setSorting,
  });
  const found = table
    .getFilteredRowModel()
    .rows.map(({ original }) => original);

  return (
    <DataGrid
      table={table}
      recordCount={found.length}
      isLoading={isLoading}
      aria-label="Statement lines"
      emptyMessage={
        globalFilter ? `No lines match "${globalFilter}"` : 'No lines'
      }
      tableLayout={{
        width: 'fixed',
        headerSticky: true,
        cellBorder: !isMobile,
      }}
      renderGroupRow={(row) => (
        <GroupHeading
          group={row.original.group}
          lines={row.getLeafRows().map(({ original }) => original)}
          isOpen={row.getIsExpanded()}
          onToggle={() => row.toggleExpanded()}
        />
      )}
    >
      {/* Takes the whole height: a virtual table this has to grow with would draw no rows. */}
      <div className="flex min-h-0 flex-1 flex-col">
        <DataGridContainer
          className={cn(
            VIEWPORT_FILLED_DATA_GRID_CONTAINER_CLASSNAME,
            'flex-1 rounded-lg border'
          )}
        >
          <DataGridScrollArea
            className={VIEWPORT_FILLED_DATA_GRID_SCROLL_AREA_CLASSNAME}
            orientation={isMobile ? 'vertical' : 'both'}
          >
            {isLoading ? (
              <DataGridTable renderHeader={!isMobile} />
            ) : (
              <DataGridTableVirtual
                estimateSize={isMobile ? 73 : 41}
                renderHeader={!isMobile}
                virtualizerOptions={{ measureElement: rowHeight }}
              />
            )}
          </DataGridScrollArea>
          {isLoading ? null : (
            <StatementTotals lines={found} total={lines.length} />
          )}
        </DataGridContainer>
      </div>
    </DataGrid>
  );
};
