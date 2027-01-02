import {
  CalendarDays,
  ChevronRight,
  Coins,
  Layers2,
  NotepadText,
  StickyNote,
  Tag,
  Users,
} from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import { DataGridColumnHeader } from '@ploutizo/ui/components/reui/data-grid/data-grid-column-header';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { cn } from '@ploutizo/ui/lib/utils';
import { formatCurrency } from '@ploutizo/utils/currency';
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
import type { StatementLine, StatementSort } from './statementLines';
import type { ColumnDef } from '@tanstack/react-table';
import type { ComponentType } from 'react';

export type StatementGroupRow = {
  kind: 'group';
  id: string;
  label: string;
  count: number;
  /** What the group's expenses come to. */
  spent: number;
  isOpen: boolean;
  onToggle: () => void;
};

export type StatementGridRow =
  StatementGroupRow | { kind: 'line'; id: string; line: StatementLine };

type Column = ColumnDef<DataGridFeatures, StatementGridRow>;

const GroupToggle = ({ group }: { group: StatementGroupRow }) => (
  <Button
    type="button"
    variant="ghost"
    data-group
    aria-expanded={group.isOpen}
    className="-ms-2 px-2 font-semibold max-md:h-11"
    onClick={group.onToggle}
  >
    <ChevronRight
      className={cn('transition-transform', group.isOpen && 'rotate-90')}
      aria-hidden="true"
    />
    {group.id === 'needs_attention' ? (
      <span className="size-2 rounded-full bg-warning md:hidden" />
    ) : null}
    {group.label}
    <span className="font-normal text-muted-foreground">{group.count}</span>
  </Button>
);

const GroupTotal = ({ group }: { group: StatementGroupRow }) =>
  group.spent > 0 ? (
    <span className="text-muted-foreground tabular-nums">
      {formatCurrency(group.spent)}
    </span>
  ) : null;

const lineColumn = (
  id: StatementSort['id'],
  title: string,
  icon: LucideIcon,
  size: number,
  Cell: ComponentType<{ line: StatementLine }>,
  { header, cell }: Pick<Column, 'header' | 'cell'> = {}
): Column => ({
  id,
  // The page sorts, inside each group. The grid only needs to know it can.
  accessorFn: () => null,
  enableSorting: true,
  header:
    header ??
    (({ column }) => (
      <DataGridColumnHeader
        column={column}
        title={title}
        icon={columnHeaderIcon(icon)}
      />
    )),
  size,
  meta: {
    headerTitle: title,
    cellClassName: 'has-data-question:bg-warning/15',
    skeleton: <Skeleton className="h-4 w-3/4" />,
  },
  cell:
    cell ??
    (({ row: { original } }) =>
      original.kind === 'line' ? <Cell line={original.line} /> : null),
});

const LineNote = ({ line }: { line: StatementLine }) => (
  <span className="block truncate text-muted-foreground">{line.note}</span>
);

export const STATEMENT_COLUMNS: Column[] = [
  lineColumn('date', 'Date', CalendarDays, 120, LineDate),
  lineColumn('type', 'Type', Layers2, 120, LineType),
  lineColumn('description', 'Description', NotepadText, 300, LineDescription, {
    cell: ({ row: { original } }) =>
      original.kind === 'line' ? (
        <LineDescription line={original.line} />
      ) : (
        <GroupToggle group={original} />
      ),
  }),
  lineColumn('category', 'Category', Tag, 220, LineCategory),
  lineColumn('assignees', 'Assignees', Users, 130, LineAssignees),
  lineColumn('note', 'Note', StickyNote, 160, LineNote),
  lineColumn('amount', 'Amount', Coins, 130, LineAmount, {
    header: ({ column }) => (
      <RightAlignedColumnHeader
        column={column}
        title="Amount"
        icon={columnHeaderIcon(Coins)}
      />
    ),
    cell: ({ row: { original } }) => (
      <RightAlignedCell>
        {original.kind === 'line' ? (
          <LineAmount line={original.line} />
        ) : (
          <GroupTotal group={original} />
        )}
      </RightAlignedCell>
    ),
  }),
];

/** The same rows as a list: one cell across. */
export const STATEMENT_PHONE_COLUMNS: Column[] = [
  {
    id: 'line',
    meta: {
      cellClassName: 'has-data-question:bg-warning/15',
      skeleton: <Skeleton className="h-10 w-full" />,
    },
    cell: ({ row: { original } }) =>
      original.kind === 'line' ? (
        <LineOnPhone line={original.line} />
      ) : (
        <div className="flex items-center justify-between">
          <GroupToggle group={original} />
          <GroupTotal group={original} />
        </div>
      ),
  },
];
