// Ploutizo: part of ReUI's data-grid-table.tsx, in its own file because lint wants component
// files to export only components.
import type { ColumnDef } from '@tanstack/react-table';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid-features';
import {
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from '@/components/reui/data-grid/data-grid-table';

// Ploutizo: no `pinned` option. ReUI's sets a `meta` field that nothing reads.
// To pin the column, put `select` in the table's `columnPinning` state.
export const createDataGridSelectColumn = <TData extends object>(options?: {
  size?: number;
}): ColumnDef<DataGridFeatures, TData> => {
  const { size = 32 } = options ?? {};
  return {
    id: 'select',
    header: () => <DataGridTableRowSelectAll />,
    cell: ({ row }) => <DataGridTableRowSelect row={row} />,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
    size,
    meta: {
      headerClassName: '',
      cellClassName: '',
    },
  };
};
