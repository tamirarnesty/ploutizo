import { useCallback, useMemo, useState } from 'react';
import { useTable } from '@tanstack/react-table';
import {
  DataGrid,
  DataGridContainer,
} from '@ploutizo/ui/components/reui/data-grid/data-grid';
import { dataGridFeatures } from '@ploutizo/ui/components/reui/data-grid/data-grid-features';
import { DataGridTableDnd } from '@ploutizo/ui/components/reui/data-grid/data-grid-table-dnd';
import { DataGridScrollArea } from '@ploutizo/ui/components/reui/data-grid/data-grid-scroll-area';
import { DataGridPagination } from '@ploutizo/ui/components/reui/data-grid/data-grid-pagination';
import { ContextMenuItem } from '@ploutizo/ui/components/context-menu';
import type { TransactionRow } from '@ploutizo/validators';
import { DataGridRowContextMenu } from '@/components/data-grid/DataGridRowContextMenu';
import {
  DATA_GRID_PAGINATION_ROW_CLASSNAME,
  PAGINATED_DATA_GRID_SCROLL_ORIENTATION,
} from '@/components/data-grid/dataGridSharedLayout';
import { ConfirmDestructiveDialog } from '@/components/ConfirmDestructiveDialog';
import { TRANSACTION_COLUMN_PINNING } from '@/lib/prefs/transactionColumnLayout';
import { useDeleteWithUndo } from './useDeleteWithUndo';
import { useTransactionColumnLayout } from './useTransactionColumnLayout';
import { buildColumns } from './TransactionColumns';
import { TransactionRowActionMenuItems } from './TransactionRowActionMenus';
import { getTransactionRowActions } from './transactionRowActions';
import { TransactionsTableEmpty } from './TransactionTableEmpty';
import { TransactionsTableEmptyFiltered } from './TransactionTableEmptyFiltered';
import { TransactionsAmountFooter } from './TransactionsAmountFooter';
import { isTransactionSortField } from './transactionSearch';
import type { TransactionSearch } from './transactionSearch';

interface TransactionsTableProps {
  transactions: TransactionRow[];
  total: number;
  isLoading: boolean;
  page: number;
  limit: number;
  sort: TransactionSearch['sort'];
  order: TransactionSearch['order'];
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onSortChange: (col: TransactionSearch['sort'], dir: 'asc' | 'desc') => void;
  onFilteredEmpty: boolean; // true when filters active and no results
  onClearFilters: () => void;
  onAddTransaction: () => void;
  onEdit: (transaction: TransactionRow) => void;
  onOpenOriginal: (id: string) => void;
}

export const TransactionsTable = ({
  transactions,
  total,
  isLoading,
  page,
  limit,
  sort,
  order,
  onPageChange,
  onLimitChange,
  onSortChange,
  onFilteredEmpty,
  onClearFilters,
  onAddTransaction,
  onEdit,
  onOpenOriginal,
}: TransactionsTableProps) => {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const { deleteWithUndo, isPending: isDeleting } = useDeleteWithUndo();

  const handleConfirmDelete = () => {
    if (!deleteId) return;
    // AlertDialogAction fires onClick BEFORE closing the dialog, so deleteId is still
    // valid here. The dialog closes via onOpenChange(false) after this returns.
    deleteWithUndo(deleteId);
  };

  const columns = useMemo(
    () => buildColumns(setDeleteId, onEdit, onOpenOriginal),
    [setDeleteId, onEdit, onOpenOriginal]
  );

  const {
    columnOrder,
    columnSizing,
    moveColumn,
    onColumnOrderChange,
    onColumnSizingChange,
  } = useTransactionColumnLayout();

  const handleColumnDragEnd = useCallback(
    (event: {
      active: { id: string | number };
      over: { id: string | number } | null;
    }) => {
      if (!event.over) return;
      moveColumn(String(event.active.id), String(event.over.id));
    },
    [moveColumn]
  );

  const renderRowContextMenu = useCallback(
    (transaction: TransactionRow) => (
      <TransactionRowActionMenuItems
        actions={getTransactionRowActions(transaction, {
          onEdit,
          onDelete: setDeleteId,
        })}
        MenuItem={ContextMenuItem}
      />
    ),
    [onEdit]
  );

  const table = useTable({
    features: dataGridFeatures,
    data: transactions,
    columns,
    manualPagination: true,
    manualSorting: true,
    rowCount: total,
    state: {
      pagination: { pageIndex: page - 1, pageSize: limit },
      sorting: [{ id: sort ?? 'date', desc: order === 'desc' }],
      columnOrder,
      columnPinning: TRANSACTION_COLUMN_PINNING,
      columnSizing,
    },
    onColumnOrderChange,
    onColumnSizingChange,
    onPaginationChange: (updater) => {
      const next =
        typeof updater === 'function'
          ? updater({ pageIndex: page - 1, pageSize: limit })
          : updater;
      if (next.pageSize !== limit) {
        onLimitChange(next.pageSize);
      } else {
        onPageChange(next.pageIndex + 1);
      }
    },
    onSortingChange: (updater) => {
      const next =
        typeof updater === 'function'
          ? updater([{ id: sort ?? 'date', desc: order === 'desc' }])
          : updater;
      const col = next[0];
      if (!isTransactionSortField(col.id)) {
        return;
      }
      onSortChange(col.id, col.desc ? 'desc' : 'asc');
    },
  });

  // Empty states (D-24, D-25) — rendered before DataGrid
  if (!isLoading && transactions.length === 0) {
    if (onFilteredEmpty) {
      return <TransactionsTableEmptyFiltered onClearFilters={onClearFilters} />;
    }
    return <TransactionsTableEmpty onAddTransaction={onAddTransaction} />;
  }

  return (
    <>
      <ConfirmDestructiveDialog
        open={deleteId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null);
        }}
        title="Delete transaction?"
        description="This removes the transaction. You can undo it for a few seconds afterwards."
        confirmLabel="Delete transaction"
        onConfirm={handleConfirmDelete}
        isPending={isDeleting}
      />

      <DataGrid
        table={table}
        recordCount={total}
        isLoading={isLoading}
        emptyMessage="No transactions yet"
        tableLayout={{
          width: 'fixed',
          columnsResizable: true,
          columnsDraggable: true,
        }}
      >
        <div className="w-full space-y-2.5">
          <DataGridContainer>
            <DataGridRowContextMenu renderMenu={renderRowContextMenu}>
              <DataGridScrollArea
                orientation={PAGINATED_DATA_GRID_SCROLL_ORIENTATION}
              >
                <DataGridTableDnd
                  handleDragEnd={handleColumnDragEnd}
                  footerContent={
                    transactions.length > 0 ? (
                      <TransactionsAmountFooter
                        table={table}
                        rows={transactions}
                      />
                    ) : null
                  }
                />
              </DataGridScrollArea>
            </DataGridRowContextMenu>
          </DataGridContainer>
          <DataGridPagination className={DATA_GRID_PAGINATION_ROW_CLASSNAME} />
        </div>
      </DataGrid>
    </>
  );
};
