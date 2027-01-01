/** @vitest-environment jsdom */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { useTable } from '@tanstack/react-table';
import { expect, it } from 'vitest';
import type { ColumnDef } from '@tanstack/react-table';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid-features';
import {
  DataGrid,
  DataGridContainer,
} from '@/components/reui/data-grid/data-grid';
import { DataGridCellSelection } from '@/components/reui/data-grid/data-grid-cell-selection';
import { dataGridFeatures } from '@/components/reui/data-grid/data-grid-features';
import { DataGridTable } from '@/components/reui/data-grid/data-grid-table';

type Shop = { id: string; name: string };

const columns: ColumnDef<DataGridFeatures, Shop>[] = [
  {
    accessorKey: 'name',
    header: 'Name',
    meta: { cellEdit: { control: 'text' } },
  },
];
const coffee = { id: 'a', name: 'Coffee' };

const Grid = ({ shops }: { shops: Shop[] }) => {
  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: shops,
    getRowId: (shop) => shop.id,
  });
  return (
    <DataGrid
      table={table}
      recordCount={shops.length}
      tableLayout={{ cellSelection: true }}
      onCellsChange={() => {}}
    >
      <DataGridContainer>
        <DataGridTable />
        <DataGridCellSelection />
      </DataGridContainer>
    </DataGrid>
  );
};

it('keeps the text and the caret of an open cell when rows change', async () => {
  const { rerender } = render(<Grid shops={[coffee]} />);
  const cell = screen.getByText('Coffee');
  fireEvent.mouseDown(cell);
  fireEvent.mouseUp(cell);
  fireEvent.doubleClick(cell);
  const editor = screen.getByRole<HTMLInputElement>('textbox', {
    name: 'Name',
  });
  fireEvent.change(editor, { target: { value: 'Coffee shop' } });
  editor.setSelectionRange(3, 3);

  rerender(<Grid shops={[{ id: 'b', name: 'Bakery' }, coffee]} />);
  // The editor follows its cell once the browser reports the new rows.
  await act(async () => {});

  expect(screen.getByRole('textbox', { name: 'Name' })).toBe(editor);
  expect(editor.value).toBe('Coffee shop');
  expect(editor.selectionStart).toBe(3);
});
