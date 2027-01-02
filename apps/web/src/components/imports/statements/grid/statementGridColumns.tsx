import {
  CalendarDays,
  Coins,
  Layers2,
  NotepadText,
  StickyNote,
  Tag,
  Users,
} from 'lucide-react';
import { DataGridColumnHeader } from '@ploutizo/ui/components/reui/data-grid/data-grid-column-header';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { memberFullLabel } from '@ploutizo/utils';
import type { DataGridFeatures } from '@ploutizo/ui/components/reui/data-grid/data-grid-features';
import {
  RightAlignedCell,
  RightAlignedColumnHeader,
} from '@/components/dashboard/card-balances/RightAlignedColumnHeader';
import { columnHeaderIcon } from '@/components/data-grid/columnHeaderIcon';
import {
  LineAmount,
  LineAssignees,
  LineCategory,
  LineDate,
  LineDescription,
  LineOnPhone,
  LineType,
} from './StatementLineCells';
import type { LucideIcon } from 'lucide-react';
import type { StatementLine, StatementLineGroup } from './statementLines';
import type { ColumnDef } from '@tanstack/react-table';
import type { ComponentType } from 'react';

type Column = ColumnDef<DataGridFeatures, StatementLine>;

export const GROUP_LABELS = {
  needs_attention: 'Needs attention',
  ready: 'Ready to add',
  matched: 'Matched',
} satisfies Record<StatementLineGroup, string>;

const lineColumn = (
  id: string,
  title: string,
  icon: LucideIcon,
  size: number,
  Cell: ComponentType<{ line: StatementLine }>,
  /** What it sorts by. Lines with nothing there stay last, either way round. */
  sortValue: (line: StatementLine) => string | number | null | undefined,
  overrides: Pick<Column, 'header' | 'cell'> = {}
): Column => ({
  id,
  accessorFn: (line) => {
    const value = sortValue(line);
    return value === null || value === '' ? undefined : value;
  },
  sortFn: id === 'amount' ? 'basic' : 'text',
  sortUndefined: 'last',
  header: ({ column }) => (
    <DataGridColumnHeader
      column={column}
      title={title}
      icon={columnHeaderIcon(icon)}
    />
  ),
  size,
  meta: {
    headerTitle: title,
    cellClassName: 'has-data-question:bg-warning/15',
    skeleton: <Skeleton className="h-4 w-3/4" />,
  },
  cell: ({ row }) => <Cell line={row.original} />,
  ...overrides,
});

const LineNote = ({ line }: { line: StatementLine }) => (
  <span className="block truncate text-muted-foreground">{line.note}</span>
);

export const STATEMENT_COLUMNS: Column[] = [
  // Only groups by it: the heading says it, so its cells never show.
  { id: 'group', accessorFn: (line) => line.group },
  lineColumn('date', 'Date', CalendarDays, 120, LineDate, ({ date }) => date),
  lineColumn('type', 'Type', Layers2, 120, LineType, ({ type }) => type),
  lineColumn(
    'description',
    'Description',
    NotepadText,
    300,
    LineDescription,
    ({ description }) => description
  ),
  lineColumn(
    'category',
    'Category',
    Tag,
    220,
    LineCategory,
    ({ category, paidFrom }) => category?.name ?? paidFrom
  ),
  lineColumn(
    'assignees',
    'Assignees',
    Users,
    130,
    LineAssignees,
    ({ assignees }) => assignees.map(memberFullLabel).join()
  ),
  lineColumn('note', 'Note', StickyNote, 160, LineNote, ({ note }) => note),
  lineColumn(
    'amount',
    'Amount',
    Coins,
    130,
    LineAmount,
    // Money in counts against money out, as the signs on screen do.
    ({ amount, type }) =>
      amount === null || type === 'expense' ? amount : -amount,
    {
      header: ({ column }) => (
        <RightAlignedColumnHeader
          column={column}
          title="Amount"
          icon={columnHeaderIcon(Coins)}
        />
      ),
      cell: ({ row }) => (
        <RightAlignedCell>
          <LineAmount line={row.original} />
        </RightAlignedCell>
      ),
    }
  ),
  // The whole line in one cell, for a phone.
  {
    id: 'line',
    meta: {
      cellClassName: 'has-data-question:bg-warning/15',
      skeleton: <Skeleton className="h-10 w-full" />,
    },
    cell: ({ row }) => <LineOnPhone line={row.original} />,
  },
];

/** A phone shows the one cell, anything wider shows the rest. */
export const statementColumnVisibility = (isMobile: boolean) =>
  Object.fromEntries(
    STATEMENT_COLUMNS.map(({ id = '' }) => [
      id,
      id !== 'group' && (id === 'line') === isMobile,
    ])
  );
