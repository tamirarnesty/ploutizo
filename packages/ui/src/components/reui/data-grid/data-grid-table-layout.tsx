// Ploutizo: part of ReUI's data-grid-table.tsx, in its own file because lint wants component
// files to export only components.
import { flexRender } from '@tanstack/react-table';
import type { Column, Header, Row } from '@tanstack/react-table';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid-features';
import type {
  DataGridLayoutProps,
  DataGridTableInstance,
} from '@/components/reui/data-grid/data-grid';
import type { CSSProperties } from 'react';
import { getDataGridHeaderSpans } from '@/components/reui/data-grid/data-grid-cells';

// A footer held at the bottom (its tfoot or its cells are sticky, however the
// consumer made them so) takes the track's lower end the way the sticky header
// takes its top, so the thumb never paints over the totals.
export const getStickyFooterHeight = (table: HTMLElement | null) => {
  const footer = table instanceof HTMLTableElement ? table.tFoot : null;
  if (!footer) return 0;

  const isSticky = [footer, footer.rows[0]?.cells[0]].some(
    (element) => element && getComputedStyle(element).position === 'sticky'
  );
  return isSticky ? footer.getBoundingClientRect().height : 0;
};

export const getPinningStyles = <TData extends object>(
  column: Column<DataGridFeatures, TData, unknown>,
  tableLayout?: DataGridLayoutProps<TData>['tableLayout']
): CSSProperties => {
  const isPinned = column.getIsPinned();
  const size = column.getSize();
  // The next column pinned to its edge is offset by this one's size, which a
  // table laid out by its content would squeeze or stretch.
  const keepsSize =
    tableLayout?.width === 'auto' &&
    !tableLayout.columnsResizable &&
    ((isPinned === 'start' && !column.getIsLastColumn('start')) ||
      (isPinned === 'end' && !column.getIsFirstColumn('end')));

  return {
    // Logical offsets: TanStack's "left"/"right" buckets are start/end
    // semantics, so pinned columns stick to the correct edge in RTL too
    // (identical to left/right in LTR).
    insetInlineStart:
      isPinned === 'start' ? `${column.getStart('start')}px` : undefined,
    insetInlineEnd:
      isPinned === 'end' ? `${column.getAfter('end')}px` : undefined,
    position: isPinned ? 'sticky' : undefined,
    transform: isPinned ? 'translateZ(0)' : undefined,
    contain: isPinned ? 'paint' : undefined,
    width: size,
    minWidth: keepsSize ? size : undefined,
    maxWidth: keepsSize ? size : undefined,
    zIndex: isPinned ? 30 : undefined,
  };
};

// Shared indent contract for tree rows: DataGridTableRowExpand consumes it,
// and fully custom cells can reuse it for depth alignment without the
// built-in toggle.
export const getDataGridTreeIndentStyle = <TData extends object>(
  row: Row<DataGridFeatures, TData>,
  indent: number = 20
): CSSProperties =>
  ({
    '--data-grid-tree-padding': `${row.depth * indent}px`,
  }) as CSSProperties;

/**
 * Nearest scroll-area viewport that belongs to THIS grid. A viewport outside
 * the grid's own container (e.g. a page-level ScrollArea) would make the
 * width measurement - and the virtualizer - bind the wrong box.
 */
export const getDataGridScrollAreaViewport = (
  node: HTMLElement
): HTMLElement | null => {
  const scrollViewport = node.closest<HTMLElement>(
    '[data-slot="scroll-area-viewport"]'
  );

  if (!scrollViewport) return null;

  const gridContainer = node.closest('[data-slot="data-grid"]');
  if (gridContainer && !gridContainer.contains(scrollViewport)) return null;

  return scrollViewport;
};

export type DataGridTablePinnedBoundary = 'top' | 'bottom';

export const getDataGridTableRowSections = <TData extends object>(
  table: DataGridTableInstance<TData>,
  rowsPinnable?: boolean
) => {
  if (!rowsPinnable) {
    return {
      topRows: [] as Row<DataGridFeatures, TData>[],
      centerRows: table.getRowModel().rows,
      bottomRows: [] as Row<DataGridFeatures, TData>[],
    };
  }

  return {
    topRows: table.getTopRows(),
    centerRows: table.getCenterRows(),
    bottomRows: table.getBottomRows(),
  };
};

export const getDataGridTableResolvedRows = <TData extends object>(
  table: DataGridTableInstance<TData>,
  rowsPinnable?: boolean
) => {
  const { topRows, centerRows, bottomRows } = getDataGridTableRowSections(
    table,
    rowsPinnable
  );
  const resolvedRows: Array<{
    row: Row<DataGridFeatures, TData>;
    pinnedBoundary?: DataGridTablePinnedBoundary;
  }> = [];

  topRows.forEach((row, index) => {
    resolvedRows.push({
      row,
      pinnedBoundary:
        index === topRows.length - 1 &&
        (centerRows.length > 0 || bottomRows.length > 0)
          ? 'top'
          : undefined,
    });
  });

  centerRows.forEach((row) => {
    resolvedRows.push({ row });
  });

  bottomRows.forEach((row, index) => {
    resolvedRows.push({
      row,
      pinnedBoundary:
        index === 0 && (centerRows.length > 0 || topRows.length > 0)
          ? 'bottom'
          : undefined,
    });
  });

  return resolvedRows;
};

export const getDataGridTableMergedHeaderGroups = <TData extends object>(
  table: DataGridTableInstance<TData>
) => {
  const leftHeaderGroups = table.getStartHeaderGroups();
  const centerHeaderGroups = table.getCenterHeaderGroups();
  const rightHeaderGroups = table.getEndHeaderGroups();
  const headerGroupCount = Math.max(
    leftHeaderGroups.length,
    centerHeaderGroups.length,
    rightHeaderGroups.length
  );
  const spans = getDataGridHeaderSpans(table);
  // Headers a meta.headerColSpan cell covers, by that cell's header id.
  const coveredHeaders = new Map<
    string,
    Header<DataGridFeatures, TData, unknown>[]
  >();

  // TanStack gives a merged run rowSpan N on its top cell and 0 on the cells
  // it covers, so the covered ones are not rendered at all.
  const getRenderedHeaders = (
    headers: Header<DataGridFeatures, TData>[] = []
  ) => {
    const rendered = headers.filter((header) => header.rowSpan !== 0) as Header<
      DataGridFeatures,
      TData,
      unknown
    >[];
    if (!spans.size) return rendered;

    const cells: Header<DataGridFeatures, TData, unknown>[] = [];
    for (let index = 0; index < rendered.length; index++) {
      const header = rendered[index];
      cells.push(header);
      const coveredColumns = header.column.columns.length
        ? undefined
        : spans.get(header.column.id);
      if (!coveredColumns) continue;

      // Siblings share their header chain, so each covered cell sits right
      // after the owner in this row with the same rowSpan.
      const covered: Header<DataGridFeatures, TData, unknown>[] = [];
      for (const coveredColumn of coveredColumns) {
        const next = rendered[index + 1 + covered.length];
        if (
          next?.column.id !== coveredColumn.id ||
          next.rowSpan !== header.rowSpan
        ) {
          break;
        }
        covered.push(next);
      }
      if (!covered.length) continue;

      coveredHeaders.set(header.id, covered);
      index += covered.length;
    }

    return cells;
  };

  return Array.from({ length: headerGroupCount }, (_, index) => {
    const leftGroup = leftHeaderGroups[index];
    const centerGroup = centerHeaderGroups[index];
    const rightGroup = rightHeaderGroups[index];

    return {
      id:
        [leftGroup?.id, centerGroup?.id, rightGroup?.id]
          .filter(Boolean)
          .join(':') || `header-group-${index}`,
      headers: [
        ...(leftGroup?.headers ?? []),
        ...(centerGroup?.headers ?? []),
        ...(rightGroup?.headers ?? []),
      ] as Header<DataGridFeatures, TData, unknown>[],
      // The cells this row renders, per pinning family.
      startHeaders: getRenderedHeaders(leftGroup?.headers),
      centerHeaders: getRenderedHeaders(centerGroup?.headers),
      endHeaders: getRenderedHeaders(rightGroup?.headers),
      coveredHeaders,
    };
  });
};

// A placeholder heading a merged run renders its column's header; one left
// unmerged would repeat the header of the leaf below it.
export const renderDataGridTableHeadCellContent = <TData extends object>(
  header: Header<DataGridFeatures, TData, unknown>
) =>
  header.isPlaceholder && header.rowSpan <= 1
    ? null
    : flexRender(header.column.columnDef.header, header.getContext());

// A span's handle drives its last covered leaf; end-pinned, it sits on the
// start edge and drives the owner, as an end-pinned group's handle does.
export const getDataGridHeadCellResizeHeader = <TData extends object>(
  header: Header<DataGridFeatures, TData, unknown>,
  coveredHeaders?: Header<DataGridFeatures, TData, unknown>[]
) =>
  coveredHeaders?.length && header.column.getIsPinned() !== 'end'
    ? coveredHeaders[coveredHeaders.length - 1]
    : header;

// A span sums its covered leaves' variables, so a live resize of any of them
// moves its edge too.
export const getDataGridHeadCellSizeVar = <TData extends object>(
  header: Header<DataGridFeatures, TData, unknown>,
  coveredHeaders: Header<DataGridFeatures, TData, unknown>[] = []
) => {
  if (!coveredHeaders.length)
    return `calc(var(--header-${header.id}-size) * 1px)`;

  const sizes = [header, ...coveredHeaders].map(
    (spanned) => `var(--header-${spanned.id}-size)`
  );
  return `calc((${sizes.join(' + ')}) * 1px)`;
};

export const hasDataGridTableRightPinnedColumns = <TData extends object>(
  table: DataGridTableInstance<TData>
) => (table.state.columnPinning.end?.length ?? 0) > 0;
