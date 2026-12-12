import {
  Activity,
  CalendarClock,
  ChartPie,
  Coins,
  CreditCard,
  Users,
} from 'lucide-react';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { DataGridColumnHeader } from '@ploutizo/ui/components/reui/data-grid/data-grid-column-header';
import type { DataGridFeatures } from '@ploutizo/ui/components/reui/data-grid/data-grid-features';
import type { CardBalanceRowViewModel } from '@/components/dashboard/card-balances/buildCardBalanceViewModels';
import type { CardBalancesSettleClickHandler } from '@/components/dashboard/card-balances/types';
import { CardBalancesActionCell } from '@/components/dashboard/card-balances/CardBalancesActionCell';
import { CardBalancesBreakdownCell } from '@/components/dashboard/card-balances/CardBalancesBreakdownCell';
import {
  renderCardBalancesBalanceCell,
  renderCardBalancesCardCell,
  renderCardBalancesDueCell,
  renderCardBalancesOwnerCell,
} from '@/components/dashboard/card-balances/cardBalancesColumnCells';
import { SettlementStatusBadge } from '@/components/dashboard/card-balances/SettlementStatusBadge';
import { RightAlignedColumnHeader } from '@/components/dashboard/card-balances/RightAlignedColumnHeader';
import { columnHeaderIcon } from '@/components/data-grid/columnHeaderIcon';
import type { ColumnDef } from '@tanstack/react-table';

/** Sketch 006 / grid-structure-and-density.md column order */
export const buildCardBalancesColumns = (
  onSettleClick: CardBalancesSettleClickHandler
): ColumnDef<DataGridFeatures, CardBalanceRowViewModel>[] => [
  {
    id: 'card',
    accessorFn: (row) => row.account.name,
    enableSorting: false,
    header: ({ column }) => (
      <DataGridColumnHeader
        column={column}
        title="Card"
        icon={columnHeaderIcon(CreditCard)}
      />
    ),
    size: 166,
    meta: {
      headerClassName: 'min-w-[160px]',
      cellClassName: 'min-w-[160px]',
      skeleton: (
        <div className="flex flex-col gap-1">
          <Skeleton className="h-4 w-28 motion-safe:animate-pulse" />
          <Skeleton className="h-3 w-20 motion-safe:animate-pulse" />
        </div>
      ),
    },
    cell: ({ row }) => renderCardBalancesCardCell(row.original.account),
  },
  {
    id: 'owner',
    enableSorting: false,
    header: ({ column }) => (
      <DataGridColumnHeader
        column={column}
        title="Owner"
        icon={columnHeaderIcon(Users)}
      />
    ),
    size: 92,
    meta: {
      headerClassName: 'min-w-[92px]',
      cellClassName: 'min-w-[92px]',
      skeleton: <Skeleton className="h-4 w-16 motion-safe:animate-pulse" />,
    },
    cell: ({ row }) => renderCardBalancesOwnerCell(row.original.ownerDisplay),
  },
  {
    id: 'balance',
    accessorFn: (row) => row.totalBalanceCents,
    enableSorting: true,
    header: ({ column }) => (
      <RightAlignedColumnHeader
        column={column}
        title="Balance"
        icon={columnHeaderIcon(Coins)}
      />
    ),
    size: 112,
    meta: {
      headerClassName: 'min-w-[112px]',
      cellClassName: 'min-w-[112px]',
      skeleton: (
        <Skeleton className="ms-auto h-4 w-16 motion-safe:animate-pulse" />
      ),
    },
    cell: ({ row }) =>
      renderCardBalancesBalanceCell(row.original.totalBalanceCents),
  },
  {
    id: 'due',
    accessorFn: (row) => row.dueDate,
    enableSorting: true,
    sortFn: (rowA, rowB) => {
      const av = rowA.original.dueDate;
      const bv = rowB.original.dueDate;
      if (!av && !bv) return 0;
      if (!av) return 1;
      if (!bv) return -1;
      return av.localeCompare(bv);
    },
    header: ({ column }) => (
      <RightAlignedColumnHeader
        column={column}
        title="Due"
        icon={columnHeaderIcon(CalendarClock)}
      />
    ),
    size: 92,
    meta: {
      headerClassName: 'min-w-[92px]',
      cellClassName: 'min-w-[92px]',
      skeleton: (
        <Skeleton className="ms-auto h-4 w-12 motion-safe:animate-pulse" />
      ),
    },
    cell: ({ row }) => renderCardBalancesDueCell(row.original.dueDate),
  },
  {
    id: 'status',
    enableSorting: false,
    header: ({ column }) => (
      <DataGridColumnHeader
        column={column}
        title="Status"
        icon={columnHeaderIcon(Activity)}
      />
    ),
    size: 104,
    meta: {
      headerClassName: 'min-w-[104px]',
      cellClassName: 'min-w-[104px]',
      skeleton: (
        <Skeleton className="h-5 w-16 rounded-full motion-safe:animate-pulse" />
      ),
    },
    cell: ({ row }) => <SettlementStatusBadge status={row.original.status} />,
  },
  {
    id: 'breakdown',
    enableSorting: false,
    header: ({ column }) => (
      <DataGridColumnHeader
        column={column}
        title="Attribution"
        icon={columnHeaderIcon(ChartPie)}
      />
    ),
    size: 374,
    meta: {
      headerClassName: 'min-w-[360px]',
      cellClassName: 'min-w-[360px]',
      skeleton: <Skeleton className="h-10 w-full motion-safe:animate-pulse" />,
    },
    cell: ({ row }) => <CardBalancesBreakdownCell row={row.original} />,
  },
  {
    id: 'action',
    enableSorting: false,
    header: () => <span className="sr-only">Settle</span>,
    size: 48,
    meta: {
      headerClassName: 'w-12 max-w-12',
      cellClassName: 'w-12 max-w-12 pe-1',
    },
    cell: ({ row }) => (
      <CardBalancesActionCell
        row={row.original}
        onSettleClick={onSettleClick}
      />
    ),
  },
];
