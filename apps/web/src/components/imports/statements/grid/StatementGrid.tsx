import { useMemo, useState } from 'react';
import { useTable } from '@tanstack/react-table';
import {
  DataGrid,
  DataGridContainer,
} from '@ploutizo/ui/components/reui/data-grid/data-grid';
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
  STATEMENT_COLUMNS,
  STATEMENT_PHONE_COLUMNS,
} from './statementGridColumns';
import {
  searchStatementLines,
  sortStatementLines,
  sumStatementLines,
} from './statementLines';
import type { SortingState } from '@tanstack/react-table';
import type { StatementGridRow } from './statementGridColumns';
import type {
  StatementLine,
  StatementLineGroup,
  StatementSort,
} from './statementLines';

// Lines can't be added or skipped one by one yet, so no line is in those groups.
const GROUPS: { id: StatementLineGroup; label: string }[] = [
  { id: 'needs_attention', label: 'Needs attention' },
  { id: 'ready', label: 'Ready to add' },
  { id: 'matched', label: 'Matched' },
];

const OPEN_AT_FIRST: readonly StatementLineGroup[] = [
  'needs_attention',
  'ready',
];

const SKELETON_ROWS = { pageIndex: 0, pageSize: 12 };
const NO_LINES: readonly StatementLine[] = [];

const StatementTotals = ({ lines }: { lines: readonly StatementLine[] }) => {
  const totals = [
    { label: 'Returned', amount: sumStatementLines(lines, 'refund') },
    { label: 'Settled', amount: sumStatementLines(lines, 'settlement') },
    { label: 'Spent', amount: sumStatementLines(lines, 'expense') },
  ];
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t px-3 py-2.5 text-sm text-muted-foreground max-md:text-xs">
      <span role="status">
        {lines.length} {lines.length === 1 ? 'line' : 'lines'}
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
  const [openGroups, setOpenGroups] = useState(OPEN_AT_FIRST);
  const [sorting, setSorting] = useState<SortingState>([]);

  const found = useMemo(
    () => searchStatementLines(lines, search),
    [lines, search]
  );

  const rows = useMemo(() => {
    const [sort] = sorting as (StatementSort | undefined)[];
    const sorted = sort ? sortStatementLines(found, sort) : found;
    return GROUPS.flatMap(({ id, label }): StatementGridRow[] => {
      const groupLines = sorted.filter(({ group }) => group === id);
      if (groupLines.length === 0) return [];
      const isOpen = openGroups.includes(id);
      const group: StatementGridRow = {
        kind: 'group',
        id,
        label,
        count: groupLines.length,
        spent: sumStatementLines(groupLines, 'expense'),
        isOpen,
        onToggle: () =>
          setOpenGroups((current) =>
            current.includes(id)
              ? current.filter((open) => open !== id)
              : [...current, id]
          ),
      };
      if (!isOpen) return [group];
      return [
        group,
        ...groupLines.map((line): StatementGridRow => ({
          kind: 'line',
          id: line.id,
          line,
        })),
      ];
    });
  }, [found, sorting, openGroups]);

  const table = useTable({
    features: dataGridFeatures,
    data: rows,
    columns: isMobile ? STATEMENT_PHONE_COLUMNS : STATEMENT_COLUMNS,
    getRowId: (row) => row.id,
    manualSorting: true,
    manualPagination: true,
    enableMultiSort: false,
    state: { sorting, pagination: SKELETON_ROWS },
    onSortingChange: setSorting,
  });

  return (
    <DataGrid
      table={table}
      recordCount={rows.length}
      isLoading={isLoading}
      aria-label="Statement lines"
      emptyMessage={
        search.trim() ? `No lines match "${search.trim()}"` : 'No lines'
      }
      tableLayout={{
        width: 'fixed',
        headerSticky: true,
        cellBorder: !isMobile,
      }}
      tableClassNames={{ bodyRow: 'has-data-group:bg-muted/50' }}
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
          {isLoading ? null : <StatementTotals lines={found} />}
        </DataGridContainer>
      </div>
    </DataGrid>
  );
};
