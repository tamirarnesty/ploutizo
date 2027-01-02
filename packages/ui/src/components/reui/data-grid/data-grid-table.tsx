'use client';

// Opted out of React Compiler with the rest of the grid (see data-grid.tsx).
'use no memo';

import { cn } from 'cn';
import { PlusIcon } from 'lucide-react';
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { Subscribe, flexRender } from '@tanstack/react-table';
import type {
  CSSProperties,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  TouchEvent as ReactTouchEvent,
  Ref,
  RefObject,
} from 'react';
import type { Cell, Column, Header, Row } from '@tanstack/react-table';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid-features';
import type {
  DataGridAutoSizeController,
  DataGridContextProps,
  DataGridLayoutProps,
  DataGridTableInstance,
} from '@/components/reui/data-grid/data-grid';
import type { DataGridTablePinnedBoundary } from '@/components/reui/data-grid/data-grid-table-layout';
import {
  getDataGridHeadCellResizeHeader,
  getDataGridHeadCellSizeVar,
  getDataGridScrollAreaViewport,
  getDataGridTableMergedHeaderGroups,
  getDataGridTableResolvedRows,
  getDataGridTreeIndentStyle,
  getPinningStyles,
  hasDataGridTableRightPinnedColumns,
  renderDataGridTableHeadCellContent,
} from '@/components/reui/data-grid/data-grid-table-layout';
import {
  useDataGrid,
  useDataGridAtom,
} from '@/components/reui/data-grid/data-grid';
import { Button } from '@/components/button';
import {
  dataGridCellSelectionCellClasses,
  getDataGridCellSelectionCellAttrs,
  getDataGridHeaderSpans,
  toDataGridDomId,
} from '@/components/reui/data-grid/data-grid-cells';
import { Spinner } from '@/components/spinner';
import { Checkbox } from '@/components/checkbox';

// Static spacing lookups; called once per cell, so they stay plain string
// picks instead of runtime variant machinery.
const headerCellSpacingVariants = ({ size }: { size?: 'dense' | 'default' }) =>
  size === 'dense' ? 'px-2 h-8' : 'px-3';

const bodyCellSpacingVariants = ({ size }: { size?: 'dense' | 'default' }) =>
  size === 'dense' ? 'px-2 py-1.5' : 'px-3 py-2';

// The truncation wrapper used when cell selection is on: it consumes the
// td padding with negative margins and restores it as its own, so its
// overflow clips at exactly the boundary the td's `truncate` used to clip
// at - including custom cells that pull into the padding the same way.
const bodyCellTruncateWrapVariants = ({
  size,
}: {
  size?: 'dense' | 'default';
}) =>
  size === 'dense'
    ? '-mx-2 -my-1.5 truncate px-2 py-1.5'
    : '-mx-3 -my-2 truncate px-3 py-2';

const footerCellSpacingVariants = ({ size }: { size?: 'dense' | 'default' }) =>
  size === 'dense' ? 'px-2 py-1.5' : 'px-3 py-2';

const assignRef = <T,>(ref: Ref<T> | undefined, value: T | null) => {
  if (!ref) return;

  if (typeof ref === 'function') {
    ref(value);
    return;
  }

  (ref as { current: T | null }).current = value;
};

/**
 * Ploutizo: `100cqw` is the width of `DataGridContainer`, so the server's HTML
 * already fills it. ReUI measures the width in the browser, which moves the
 * columns after the first paint.
 */
const getDataGridFillSize = (totalSize: number) =>
  `max(0px, 100cqw - ${totalSize}px)`;

/**
 * The box whose width the auto-size column grows into: the grid's own
 * scroll viewport, else the table viewport's parent. The live resize session
 * and the viewport must measure the same box, or the width jumps at release.
 */
const getDataGridTableFillMeasurementTarget = (
  node: HTMLElement
): HTMLElement =>
  getDataGridScrollAreaViewport(node) ?? node.parentElement ?? node;

/**
 * True for an event that reached this element only through a React portal.
 * React bubbles synthetic events along the React tree, so a pick in an
 * in-cell Select, popover or combobox (its content portalled into <body>)
 * still reaches the cell and the row. Those must not start or extend a cell
 * selection or fire onRowClick: the selection session then swallowed the
 * mouse pick, and the row kept its stale value.
 */
const isDataGridPortalEvent = (event: {
  currentTarget: Element;
  target: EventTarget | null;
}) => {
  // Duck-typed, not `instanceof Node`: a grid mounted into an iframe's
  // document is another realm, where that check fails for every target.
  const target = event.target as Node | null;
  return !(
    typeof target?.nodeType === 'number' && event.currentTarget.contains(target)
  );
};

type DataGridResizeStartEvent =
  ReactMouseEvent<HTMLElement> | ReactTouchEvent<HTMLElement>;

type DataGridResizeDocumentEvent =
  globalThis.MouseEvent | globalThis.TouchEvent;

const isDataGridTouchEvent = (
  event: DataGridResizeStartEvent | DataGridResizeDocumentEvent
): event is ReactTouchEvent<HTMLElement> | globalThis.TouchEvent =>
  'touches' in event;

type DataGridTouchListLike = {
  length: number;
  item: (index: number) => { identifier: number; clientX: number } | null;
};

const findTouchClientX = (list: DataGridTouchListLike, identifier: number) => {
  for (let i = 0; i < list.length; i++) {
    const touch = list.item(i);
    if (touch && touch.identifier === identifier) return touch.clientX;
  }

  return undefined;
};

const getDataGridResizeEventClientX = (
  event: DataGridResizeStartEvent | DataGridResizeDocumentEvent,
  touchIdentifier?: number
) => {
  if (isDataGridTouchEvent(event)) {
    if (typeof touchIdentifier === 'number') {
      return (
        findTouchClientX(event.touches, touchIdentifier) ??
        findTouchClientX(event.changedTouches, touchIdentifier)
      );
    }

    return event.touches[0]?.clientX ?? event.changedTouches[0]?.clientX;
  }

  return event.clientX;
};

const startDataGridColumnResizeOnEnd = <TData extends object>(
  event: DataGridResizeStartEvent,
  header: Header<DataGridFeatures, TData, unknown>,
  table: DataGridTableInstance<TData>,
  /**
   * Live mode: per-move width updates go straight to the table element's
   * `--col/--header` variables, so cells track the pointer with ZERO React
   * renders; state is written twice per drag (start marker, release commit)
   * instead of per mousemove - which re-renders the consumer's whole tree.
   */
  live = false,
  /** Live mode previews the meta.autoSize reflow with it, so nothing jumps. */
  autoSize?: DataGridAutoSizeController
): (() => void) | undefined => {
  const column = table.getColumn(header.column.id);

  if (!column || !column.getCanResize()) return;
  const isTouchSession = isDataGridTouchEvent(event);
  if (isTouchSession && event.touches.length > 1) return;

  event.persist?.();

  const ownerDocument = event.currentTarget.ownerDocument;
  const ownerWindow = ownerDocument.defaultView;
  const previousBodyCursor = ownerDocument.body.style.cursor;
  const previousDocumentCursor = ownerDocument.documentElement.style.cursor;
  const startSize = header.getSize();
  // Track the initiating finger so a second touch cannot move or commit the
  // resize with the wrong clientX.
  const touchIdentifier = isTouchSession
    ? event.touches[0]?.identifier
    : undefined;
  const dragStartClientX = getDataGridResizeEventClientX(
    event,
    touchIdentifier
  );
  const headerCell = event.currentTarget.closest('th');
  const headerRect = headerCell?.getBoundingClientRect();
  const liveTableElement = live ? headerCell?.closest('table') : null;
  // Live mode moves only the resized columns' variables, so the table and
  // viewport widths and the fill strip have to move with them, or
  // table-layout: fixed spreads the difference across every column until
  // the commit. Each is written in the exact form the commit render produces,
  // so the handover at release is seamless. A standalone virtual viewport is
  // the scroll container at width auto, and keeps it.
  const liveViewportElement =
    liveTableElement?.closest<HTMLElement>(
      '[data-slot="data-grid-table-viewport"]'
    ) ?? null;
  const liveViewportWidthIsComputed =
    !!liveViewportElement?.style.width.startsWith('calc(');
  const liveContainerWidth = liveViewportElement
    ? getDataGridTableFillMeasurementTarget(liveViewportElement).clientWidth
    : 0;
  const totalSizeStart = table.getTotalSize();
  const fillColumnId = table
    .getVisibleLeafColumns()
    .find((visibleColumn) => visibleColumn.columnDef.meta?.fillWidth)?.id;
  const leafColumns = getDataGridHeaderLeafColumns(header);
  // An end-pinned column is anchored at its end edge and grows from its
  // START edge, so its whole resize geometry runs mirrored, exactly like
  // RTL: the anchor is the opposite edge and the drag direction inverts.
  // A group's own pin state reads "start" when ANY leaf is, so its leaves
  // decide.
  const resizeRtl =
    (table.options.columnResizeDirection === 'rtl') !==
    (leafColumns[0]?.getIsPinned() === 'end');
  const startOffset =
    headerRect &&
    Number.isFinite(resizeRtl ? headerRect.left : headerRect.right)
      ? resizeRtl
        ? headerRect.left
        : headerRect.right
      : dragStartClientX;

  if (typeof dragStartClientX !== 'number' || typeof startOffset !== 'number') {
    return;
  }

  ownerDocument.body.style.cursor = 'col-resize';
  ownerDocument.documentElement.style.cursor = 'col-resize';

  const columnSizingStart = leafColumns.map(
    (leafColumn) => [leafColumn.id, leafColumn.getSize()] as [string, number]
  );
  // Group and merged header cells size from their own variables, which
  // must follow their leaves through a live drag too.
  const liveSpanningHeaders = liveTableElement
    ? getDataGridTableAllFlatHeaders(table)
        .filter((flatHeader) => flatHeader.subHeaders.length > 0)
        .map((flatHeader) => ({
          id: flatHeader.id,
          leaves: getDataGridHeaderLeafColumns(flatHeader).map(
            (leafColumn) =>
              [leafColumn.id, leafColumn.getSize()] as [string, number]
          ),
        }))
    : [];
  const directionMultiplier = resizeRtl ? -1 : 1;

  // Clamp the drag to the leaf columns' min/max sizes so the preview
  // indicator matches what the commit will produce (no overshoot followed by
  // a snap-back on release). columnDef always carries resolved defaults.
  let minDeltaPercentage = -0.999999;
  let maxDeltaPercentage = Number.POSITIVE_INFINITY;
  columnSizingStart.forEach(([columnId, headerSize]) => {
    if (headerSize <= 0) return;

    const leafColumn = table.getColumn(columnId);
    const minSize = leafColumn?.columnDef.minSize;
    const maxSize = leafColumn?.columnDef.maxSize;

    if (typeof minSize === 'number') {
      minDeltaPercentage = Math.max(
        minDeltaPercentage,
        minSize / headerSize - 1
      );
    }
    if (typeof maxSize === 'number' && Number.isFinite(maxSize)) {
      maxDeltaPercentage = Math.min(
        maxDeltaPercentage,
        maxSize / headerSize - 1
      );
    }
  });

  let lastClientX = dragStartClientX;
  let ended = false;
  // The autoSize column's previewed width, committed with the drag at release.
  let autoSizePreview: { columnId: string; size: number } | null = null;
  const stopListeners: Array<() => void> = [];

  const updateOffset = (clientXPos?: number, commit = false) => {
    if (typeof clientXPos !== 'number') return;

    lastClientX = clientXPos;

    const nextColumnSizing: Record<string, number> = {};
    const deltaPercentage = Math.min(
      Math.max(
        ((clientXPos - dragStartClientX) * directionMultiplier) / startSize,
        minDeltaPercentage
      ),
      maxDeltaPercentage
    );
    const deltaOffset = deltaPercentage * startSize;

    columnSizingStart.forEach(([columnId, headerSize]) => {
      nextColumnSizing[columnId] =
        Math.round(
          Math.max(headerSize + headerSize * deltaPercentage, 0) * 100
        ) / 100;
    });

    if (liveTableElement) {
      let totalSize = totalSizeStart;
      // The fill column has no size variable (see getColumnSizeVars).
      const setLiveColumnSize = (columnId: string, size: number) => {
        if (columnId === fillColumnId) return;
        liveTableElement.style.setProperty(
          `--col-${columnId}-size`,
          String(size)
        );
        liveTableElement.style.setProperty(
          `--header-${columnId}-size`,
          String(size)
        );
      };
      columnSizingStart.forEach(([columnId, headerSize]) => {
        const nextSize = nextColumnSizing[columnId];
        if (typeof nextSize !== 'number') return;
        totalSize += nextSize - headerSize;
        setLiveColumnSize(columnId, nextSize);
      });
      // An armed meta.autoSize column would reflow after the commit and move
      // every column past it, so its reflow is previewed here instead and
      // committed with the drag. A dragged autoSize column is the user's.
      const preview = autoSize?.preview(liveContainerWidth - totalSize);
      autoSizePreview =
        preview && !(preview.columnId in nextColumnSizing) ? preview : null;
      if (autoSizePreview && preview) {
        totalSize += preview.size - preview.current;
        setLiveColumnSize(preview.columnId, preview.size);
      }
      for (const spanningHeader of liveSpanningHeaders) {
        let size = 0;
        for (const [columnId, startSize] of spanningHeader.leaves) {
          size +=
            nextColumnSizing[columnId] ??
            (autoSizePreview?.columnId === columnId
              ? autoSizePreview.size
              : startSize);
        }
        liveTableElement.style.setProperty(
          `--header-${spanningHeader.id}-size`,
          String(size)
        );
      }
      const width = `calc(${totalSize}px + var(--data-grid-fill-size, 0px))`;
      liveTableElement.style.width = width;
      if (liveViewportElement) {
        if (liveViewportWidthIsComputed) {
          liveViewportElement.style.width = width;
        }
        liveViewportElement.style.setProperty(
          '--data-grid-fill-size',
          getDataGridFillSize(totalSize)
        );
      }
    } else {
      table.setColumnResizing((old) => ({
        ...old,
        startOffset,
        startSize,
        deltaOffset,
        deltaPercentage,
        columnSizingStart,
        isResizingColumn: column.id,
      }));
    }

    if (commit) {
      if (autoSizePreview) {
        nextColumnSizing[autoSizePreview.columnId] = autoSizePreview.size;
        autoSize?.adopt(autoSizePreview.columnId, autoSizePreview.size);
      }
      table.setColumnSizing((old) => ({
        ...old,
        ...nextColumnSizing,
      }));
    }
  };

  // Single teardown path: commits at the given position, removes every
  // document/window listener, and restores cursors. Safe to call more than
  // once (blur + mouseup + unmount can race).
  const endResize = (clientXPos?: number) => {
    if (ended) return;
    ended = true;

    stopListeners.forEach((stop) => stop());
    updateOffset(clientXPos, true);
    table.setColumnResizing((old) => ({
      ...old,
      isResizingColumn: false,
      startOffset: null,
      startSize: null,
      deltaOffset: null,
      deltaPercentage: null,
      columnSizingStart: [],
    }));
    ownerDocument.body.style.cursor = previousBodyCursor;
    ownerDocument.documentElement.style.cursor = previousDocumentCursor;
  };

  const mouseMoveHandler = (moveEvent: globalThis.MouseEvent) => {
    updateOffset(moveEvent.clientX);
  };
  const mouseUpHandler = (upEvent: globalThis.MouseEvent) => {
    endResize(upEvent.clientX);
  };
  const touchMoveHandler = (moveEvent: globalThis.TouchEvent) => {
    if (moveEvent.cancelable) {
      moveEvent.preventDefault();
      moveEvent.stopPropagation();
    }

    updateOffset(getDataGridResizeEventClientX(moveEvent, touchIdentifier));
  };
  const touchEndHandler = (endEvent: globalThis.TouchEvent) => {
    // Ignore other fingers lifting; only the initiating touch ends the drag.
    const clientXPos =
      typeof touchIdentifier === 'number'
        ? findTouchClientX(endEvent.changedTouches, touchIdentifier)
        : getDataGridResizeEventClientX(endEvent);

    if (typeof clientXPos !== 'number') return;

    if (endEvent.cancelable) {
      endEvent.preventDefault();
      endEvent.stopPropagation();
    }

    endResize(clientXPos);
  };
  // System-interrupted gestures and window focus loss would otherwise leave
  // the session (and its document listeners) live with no pointer held.
  const touchCancelHandler = () => {
    endResize(lastClientX);
  };
  const windowBlurHandler = () => {
    endResize(lastClientX);
  };

  const passiveIfSupported = { passive: false } as const;

  if (isTouchSession) {
    ownerDocument.addEventListener(
      'touchmove',
      touchMoveHandler,
      passiveIfSupported
    );
    ownerDocument.addEventListener(
      'touchend',
      touchEndHandler,
      passiveIfSupported
    );
    ownerDocument.addEventListener('touchcancel', touchCancelHandler);
    stopListeners.push(() => {
      ownerDocument.removeEventListener('touchmove', touchMoveHandler);
      ownerDocument.removeEventListener('touchend', touchEndHandler);
      ownerDocument.removeEventListener('touchcancel', touchCancelHandler);
    });
  } else {
    ownerDocument.addEventListener(
      'mousemove',
      mouseMoveHandler,
      passiveIfSupported
    );
    ownerDocument.addEventListener(
      'mouseup',
      mouseUpHandler,
      passiveIfSupported
    );
    stopListeners.push(() => {
      ownerDocument.removeEventListener('mousemove', mouseMoveHandler);
      ownerDocument.removeEventListener('mouseup', mouseUpHandler);
    });
  }

  if (ownerWindow) {
    ownerWindow.addEventListener('blur', windowBlurHandler);
    stopListeners.push(() =>
      ownerWindow.removeEventListener('blur', windowBlurHandler)
    );
  }

  table.setColumnResizing((old) => ({
    ...old,
    startOffset,
    startSize,
    deltaOffset: 0,
    deltaPercentage: 0,
    columnSizingStart,
    isResizingColumn: column.id,
  }));

  return () => endResize(lastClientX);
};

const getDataGridTableOrderedVisibleColumns = <TData extends object>(
  table: DataGridTableInstance<TData>
) =>
  [
    ...table.getStartVisibleLeafColumns(),
    ...table.getCenterVisibleLeafColumns(),
    ...table.getEndVisibleLeafColumns(),
  ] as Column<DataGridFeatures, TData, unknown>[];

/**
 * First or last column as the row renders it: start, center, then end.
 * `column.getIndex()` follows column order and ignores pinning, so an edge
 * check built on it picks the wrong cells once pinning moves a column away
 * from its column-order slot.
 */
const getDataGridTableColumnEdges = <TData extends object>(
  table: DataGridTableInstance<TData>,
  columnId: string
) => {
  const start = table.getStartVisibleLeafColumns();
  const center = table.getCenterVisibleLeafColumns();
  const end = table.getEndVisibleLeafColumns();
  const first = start[0] ?? center[0] ?? end[0];
  const last =
    end[end.length - 1] ?? center[center.length - 1] ?? start[start.length - 1];

  return { isFirst: first?.id === columnId, isLast: last?.id === columnId };
};

const getDataGridTableOrderedVisibleCells = <TData extends object>(
  row: Row<DataGridFeatures, TData>
) =>
  [
    ...row.getStartVisibleCells(),
    ...row.getCenterVisibleCells(),
    ...row.getEndVisibleCells(),
  ] as Cell<DataGridFeatures, TData, unknown>[];

/**
 * Every header the head rows may render: the unpinned tree plus each
 * pinning family's, whose ids carry a family prefix above the leaf row.
 */
const getDataGridTableAllFlatHeaders = <TData extends object>(
  table: DataGridTableInstance<TData>
) =>
  [
    ...table.getFlatHeaders(),
    ...table.getStartFlatHeaders(),
    ...table.getCenterFlatHeaders(),
    ...table.getEndFlatHeaders(),
  ] as Header<DataGridFeatures, TData, unknown>[];

/**
 * The leaf columns under a header, in render order: a group's leaves, or the
 * column itself for a leaf or a merged cell. v9 `getLeafHeaders` also returns
 * the header itself and every intermediate header, so those are dropped.
 */
const getDataGridHeaderLeafColumns = <TData extends object>(
  header: Header<DataGridFeatures, TData, unknown>
) => {
  if (!header.subHeaders.length) return [header.column];

  const leafColumns = header
    .getLeafHeaders()
    .filter((leafHeader) => !leafHeader.subHeaders.length)
    .map((leafHeader) => leafHeader.column);

  return leafColumns.length ? leafColumns : [header.column];
};

/**
 * Which edge of a leaf column's header draws a resting divider line, or null
 * for none. Mirrors the branches of DataGridTableHeadRowCellResize, so a
 * group cell above can continue exactly the lines its leaves draw.
 */
const getDataGridHeaderLineEdge = <TData extends object>(
  table: DataGridTableInstance<TData>,
  tableLayout: DataGridLayoutProps<TData>['tableLayout'],
  column: Column<DataGridFeatures, TData, unknown>
): 'start' | 'end' | null => {
  if (!tableLayout?.columnsResizable || !column.getCanResize()) return null;

  const isPinned = column.getIsPinned();

  if (isPinned === 'end') return tableLayout.columnsPinnable ? null : 'start';
  if (getDataGridTableColumnEdges(table, column.id).isLast) return null;
  if (isPinned) return tableLayout.columnsPinnable ? null : 'end';
  if (tableLayout.cellBorder) return null;
  if (
    tableLayout.columnsPinnable &&
    column.getIsLastColumn('center') &&
    hasDataGridTableRightPinnedColumns(table)
  ) {
    return null;
  }

  return 'end';
};

// A meta.fillWidth column absorbs the free space itself, so the fill cells
// must collapse or the strip would be counted twice.
const hasDataGridFillColumn = <TData extends object>(
  table: DataGridTableInstance<TData>
) =>
  table
    .getVisibleLeafColumns()
    .some((column) => column.columnDef.meta?.fillWidth);

const DataGridTableFillCol = () => {
  const { props, table } = useDataGrid();

  if (!props.tableLayout?.columnsResizable) return null;

  return (
    <col
      data-slot="data-grid-table-fill-col"
      style={{
        width: hasDataGridFillColumn(table)
          ? 0
          : 'var(--data-grid-fill-size, 0px)',
      }}
    />
  );
};

const DataGridTableFillHeadCell = ({
  rowSpan,
}: {
  /** Multi-level headers render one fill cell spanning every head row. */
  rowSpan?: number;
} = {}) => {
  const { props, table } = useDataGrid();

  if (!props.tableLayout?.columnsResizable) return null;

  return (
    <th
      aria-hidden="true"
      data-slot="data-grid-table-fill-head-cell"
      rowSpan={rowSpan && rowSpan > 1 ? rowSpan : undefined}
      style={{
        width: hasDataGridFillColumn(table)
          ? 0
          : 'var(--data-grid-fill-size, 0px)',
      }}
      className={cn('p-0', props.tableLayout?.headerBackground && 'bg-muted')}
    />
  );
};

const DataGridTableFillBodyCell = () => {
  const { props, table } = useDataGrid();

  if (!props.tableLayout?.columnsResizable) return null;

  return (
    <td
      aria-hidden="true"
      data-slot="data-grid-table-fill-body-cell"
      style={{
        width: hasDataGridFillColumn(table)
          ? 0
          : 'var(--data-grid-fill-size, 0px)',
      }}
      className="p-0"
    />
  );
};

const DataGridTableFillFootCell = () => {
  const { props, table } = useDataGrid();

  if (!props.tableLayout?.columnsResizable) return null;

  return (
    <td
      aria-hidden="true"
      data-slot="data-grid-table-fill-foot-cell"
      style={{
        width: hasDataGridFillColumn(table)
          ? 0
          : 'var(--data-grid-fill-size, 0px)',
      }}
      className="p-0"
    />
  );
};

/**
 * The quick-create affordance, rendered as the body's last row when
 * `onRowCreate` is set: one full-width ghost button, the Notion/Airtable
 * "+ New" idiom. What the click creates stays consumer-owned.
 */
const DataGridTableAddRow = () => {
  const context = useDataGrid();
  const { i18n, props, table } = context;

  if (!props.onRowCreate) return null;

  return (
    <tr
      data-slot="data-grid-table-add-row"
      className={cn(
        'hover:bg-muted/40 [thead+tbody_&:first-child]:border-t',
        props.tableClassNames?.rowCreate
      )}
    >
      <td
        // The extra column is the filler strip, rendered only when columns
        // are resizable.
        colSpan={
          table.getVisibleLeafColumns().length +
          (props.tableLayout?.columnsResizable ? 1 : 0)
        }
        className="p-0"
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          // Block-level flex: inline-flex would sit on the cell's text
          // baseline and push the icon and label off vertical center.
          className={cn(
            'flex w-full items-center justify-start rounded-none px-3 text-muted-foreground',
            props.tableLayout?.dense ? 'h-8 px-2' : 'h-9'
          )}
          onClick={(event) => {
            // Creating often unmounts this affordance (a draft row takes
            // its place); focus would fall to the body and strand the
            // keyboard. Hand it to the grid's focus target instead - but
            // only when it was actually lost, so a consumer that keeps
            // the button mounted keeps repeated Enter presses working.
            // A timer, not rAF: timers also run in background tabs.
            const button = event.currentTarget;
            const grid = button.closest('table');
            // Through the getter: this render's props can hold an older
            // callback, since the context counts callbacks by presence.
            context.props.onRowCreate?.();
            setTimeout(() => {
              if (
                !button.isConnected &&
                grid?.isConnected &&
                grid.tabIndex >= 0 &&
                (document.activeElement === document.body ||
                  !document.activeElement)
              ) {
                grid.focus();
              }
            }, 0);
          }}
        >
          <PlusIcon className="size-4" aria-hidden="true" />
          {props.rowCreateLabel ?? i18n.labels.rowCreate}
        </Button>
      </td>
    </tr>
  );
};

const DataGridTableBase = ({ children }: { children: ReactNode }) => {
  const { props, table, recordCount } = useDataGrid();
  // A sizing write renders the table again, so its size variables follow.
  useDataGridAtom(table.atoms.columnSizing);
  const leftVisibleColumns = table.getStartVisibleLeafColumns();
  const centerVisibleColumns = table.getCenterVisibleLeafColumns();
  const rightVisibleColumns = table.getEndVisibleLeafColumns();
  const hasRightPinnedColumns = hasDataGridTableRightPinnedColumns(table);

  /**
   * Column widths as CSS custom properties, worked out on each render (one
   * pass over the headers, never stale whatever changed them).
   * Cells reference these via calc(var(--col-X-size) * 1px) so the browser
   * handles width propagation without per-cell getSize() calls or React
   * re-renders of the body.
   */
  const getColumnSizeVars = () => {
    if (!props.tableLayout?.columnsResizable) return undefined;
    // Head rows render the pinning families' headers, whose group and
    // merged-cell ids differ from the unpinned tree's; both sets get a size.
    const headers = getDataGridTableAllFlatHeaders(table);
    // A meta.fillWidth column absorbs the filler strip. Ploutizo: it gets no
    // size variable, so its width is `auto` and it takes whatever the other
    // columns leave of the table.
    const fillColumnId = table
      .getVisibleLeafColumns()
      .find((column) => column.columnDef.meta?.fillWidth)?.id;
    const colSizes: Record<string, number> = {};
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i];
      if (header.column.id === fillColumnId) continue;
      colSizes[`--header-${header.id}-size`] = header.getSize();
      colSizes[`--col-${header.column.id}-size`] = header.column.getSize();
    }
    return colSizes;
  };
  const columnSizeVars = getColumnSizeVars();

  // With cell selection on, the table announces as a grid so the tds compute
  // as gridcells and aria-selected applies; existing grids keep their plain
  // semantic table untouched.
  const cellSelectionOn =
    !!props.tableLayout?.cellSelection && table.atoms.cellSelection != null;

  return (
    <table
      data-slot="data-grid-table"
      role={cellSelectionOn ? 'grid' : undefined}
      aria-label={props['aria-label']}
      aria-labelledby={props['aria-labelledby']}
      aria-multiselectable={
        cellSelectionOn && props.tableLayout?.cellSelectionMode !== 'single'
          ? true
          : undefined
      }
      // recordCount can undercount the rows actually present (a pinned
      // draft row a consumer keeps out of its totals), and aria-rowindex
      // is computed from the full display order; the union keeps every
      // announced index inside the announced count.
      aria-rowcount={
        cellSelectionOn
          ? Math.max(recordCount, table.getRowsInDisplayOrder().length) + 1
          : undefined
      }
      // Column windowing keeps only some of the columns in the page.
      aria-colcount={
        cellSelectionOn ? table.getVisibleLeafColumns().length : undefined
      }
      className={cn(
        'caption-bottom text-left align-middle text-sm font-normal text-foreground rtl:text-right',
        /* Opaque surfaces (pinned cells, the footer band, their premixed
           tints) read --data-grid-surface and fall back to --background;
           inside a Card that is the wrong token, so they follow --card. The
           Card value is a fallback of its own, not --data-grid-surface: set
           here on the table it would beat the consumer's ancestor value. */
        'in-data-[slot=card]:[--data-grid-card-surface:var(--card)]',
        /* Pinned-edge separators are inset box-shadows, which are physical;
           this sign flips them under RTL so each stays on its inline seam. */
        'rtl:[--data-grid-dir:-1]',
        props.tableLayout?.columnsResizable ? 'min-w-0' : 'w-full min-w-full',
        props.tableLayout?.width === 'auto' ? 'table-auto' : 'table-fixed',
        !props.tableLayout?.columnsResizable && '',
        !props.tableLayout?.columnsDraggable &&
          'border-separate border-spacing-0',
        props.tableClassNames?.base
      )}
      style={
        props.tableLayout?.columnsResizable
          ? {
              ...columnSizeVars,
              width: `calc(${table.getTotalSize()}px + var(--data-grid-fill-size, 0px))`,
            }
          : undefined
      }
    >
      <colgroup>
        {[...leftVisibleColumns, ...centerVisibleColumns].map((column) => (
          <col
            key={column.id}
            style={
              props.tableLayout?.columnsResizable
                ? { width: `calc(var(--col-${column.id}-size) * 1px)` }
                : props.tableLayout?.width === 'fixed'
                  ? { width: column.getSize() }
                  : undefined
            }
          />
        ))}
        {hasRightPinnedColumns ? <DataGridTableFillCol /> : null}
        {rightVisibleColumns.map((column) => (
          <col
            key={column.id}
            style={
              props.tableLayout?.columnsResizable
                ? { width: `calc(var(--col-${column.id}-size) * 1px)` }
                : props.tableLayout?.width === 'fixed'
                  ? { width: column.getSize() }
                  : undefined
            }
          />
        ))}
        {!hasRightPinnedColumns ? <DataGridTableFillCol /> : null}
      </colgroup>
      {children}
    </table>
  );
};

const DataGridTableViewport = ({
  children,
  className,
  viewportRef,
  style,
}: {
  children: ReactNode;
  className?: string;
  viewportRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
}) => {
  const { props, table, autoSize } = useDataGrid();
  // The width below and the auto-size re-sync follow every sizing write.
  useDataGridAtom(table.atoms.columnSizing);
  const isColumnsResizable = !!props.tableLayout?.columnsResizable;
  const viewportNodeRef = useRef<HTMLDivElement | null>(null);
  const containerWidthRef = useRef(0);
  const stopContainerObserverRef = useRef<(() => void) | null>(null);
  // v9 hands out a new table per state change. Closing over it gave the ref
  // callback below a new identity every render, and React then detached and
  // reattached it: a new ResizeObserver and a re-measure on every drag frame,
  // and a null viewportNodeRef during every child layout effect in between.
  // The latest values ride a ref instead, so the callback keeps one identity.
  const latestRef = useRef({ table, autoSize });
  useLayoutEffect(() => {
    latestRef.current = { table, autoSize };
  });

  const syncAutoSizeWidth = useCallback(() => {
    if (!viewportNodeRef.current) return;

    // Signed on purpose: a shrinking container drives the free space
    // NEGATIVE, which is exactly what tells a meta.autoSize column to hand
    // its absorbed width back.
    const latest = latestRef.current;
    latest.autoSize?.apply(
      containerWidthRef.current - latest.table.getTotalSize()
    );
  }, []);

  const handleViewportRef = useCallback(
    (node: HTMLDivElement | null) => {
      stopContainerObserverRef.current?.();
      stopContainerObserverRef.current = null;
      viewportNodeRef.current = node;
      assignRef(viewportRef, node);

      if (!node || !isColumnsResizable) return;

      const measurementTarget = getDataGridTableFillMeasurementTarget(node);

      const measure = () => {
        containerWidthRef.current = measurementTarget.clientWidth;
        syncAutoSizeWidth();
      };

      // First measure runs inside the mount commit, before paint, so any
      // meta.autoSize growth lands in the first painted frame.
      measure();

      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(measure);
        observer.observe(measurementTarget);
        stopContainerObserverRef.current = () => observer.disconnect();
      }
    },
    [isColumnsResizable, syncAutoSizeWidth, viewportRef]
  );

  // Column sizing commits and visibility changes alter the table's total size
  // without moving the container, so the auto-size column must re-sync after renders
  // the ResizeObserver never sees. No-ops when the value is unchanged.
  useLayoutEffect(() => {
    if (!isColumnsResizable) return;
    syncAutoSizeWidth();
  });

  return (
    <div
      data-slot="data-grid-table-viewport"
      ref={handleViewportRef}
      className={cn('relative min-w-full align-top', className)}
      style={{
        ...(isColumnsResizable
          ? {
              '--data-grid-fill-size': getDataGridFillSize(
                table.getTotalSize()
              ),
              width: `calc(${table.getTotalSize()}px + var(--data-grid-fill-size, 0px))`,
            }
          : undefined),
        ...style,
      }}
    >
      {children}
      <DataGridTableResizeIndicator viewportNodeRef={viewportNodeRef} />
    </div>
  );
};

const DataGridTableHead = ({ children }: { children: ReactNode }) => {
  const { props } = useDataGrid();

  return (
    <thead
      className={cn(
        props.tableClassNames?.header,
        props.tableLayout?.headerSticky && props.tableClassNames?.headerSticky
      )}
    >
      {children}
    </thead>
  );
};

const DataGridTableHeadRow = ({
  children,
}: {
  children: ReactNode;
  /** Not read: kept so callers that pass it still compile. */
  rowId: string;
}) => {
  const { props, table } = useDataGrid();
  const isMultiLevel = table.getHeaderGroups().length > 1;

  return (
    <tr
      aria-rowindex={props.tableLayout?.cellSelection ? 1 : undefined}
      className={cn(
        props.tableLayout?.headerBorder && '[&>th]:border-b',
        // Under row-merged cells a row's last child is not the last column;
        // multi-level cells drop their own end border instead.
        props.tableLayout?.cellBorder && !isMultiLevel && '*:last:border-e-0',
        props.tableLayout?.stripped && 'bg-transparent',
        props.tableLayout?.headerBackground === false && 'bg-transparent',
        props.tableClassNames?.headerRow
      )}
    >
      {children}
    </tr>
  );
};

const renderDataGridTableHeadRowCellView = <TData extends object>({
  children,
  header,
  coveredHeaders,
  dndRef,
  dndStyle,
  props,
  table,
}: {
  children: ReactNode;
  header: Header<DataGridFeatures, TData, unknown>;
  coveredHeaders: Header<DataGridFeatures, TData, unknown>[];
  dndRef?: React.Ref<HTMLTableCellElement>;
  dndStyle?: CSSProperties;
  props: DataGridLayoutProps<TData>;
  table: DataGridTableInstance<TData>;
}) => {
  const { column } = header;
  // A group cell spans several leaves, and its own column reads pinned when
  // ANY leaf is and has no index or offsets: pin state, edges and offsets
  // come from its first and last leaf instead. A leaf is both.
  const isGroup = column.columns.length > 0;
  // A span runs from its own leaf to its last covered leaf.
  const isSpan = coveredHeaders.length > 0;
  const leafColumns = isSpan
    ? [column, ...coveredHeaders.map((covered) => covered.column)]
    : getDataGridHeaderLeafColumns(header);
  const colSpan = coveredHeaders.reduce(
    (sum, covered) => sum + covered.colSpan,
    header.colSpan
  );
  const size = coveredHeaders.reduce(
    (sum, covered) => sum + covered.getSize(),
    header.getSize()
  );
  const resizeColumn = getDataGridHeadCellResizeHeader(
    header,
    coveredHeaders
  ).column;
  const firstLeaf = leafColumns[0] ?? column;
  const lastLeaf = leafColumns[leafColumns.length - 1] ?? column;
  const isPinned = firstLeaf.getIsPinned();
  const isFirstStartPinned =
    isPinned === 'start' && firstLeaf.getIsFirstColumn('start');
  const isLastStartPinned =
    isPinned === 'start' && lastLeaf.getIsLastColumn('start');
  const isFirstEndPinned =
    isPinned === 'end' && firstLeaf.getIsFirstColumn('end');
  const isLastEndPinned = isPinned === 'end' && lastLeaf.getIsLastColumn('end');
  const edges = {
    isFirst: getDataGridTableColumnEdges(table, firstLeaf.id).isFirst,
    isLast: getDataGridTableColumnEdges(table, lastLeaf.id).isLast,
  };
  const isMultiLevel = table.getHeaderGroups().length > 1;
  // Every cell that ends on the header's bottom edge - merged cells and the
  // leaf row - holds its content in a leaf-row-high band at the bottom, so
  // merged labels sit level with the leaf labels.
  const isBanded =
    header.rowSpan > 1 || (isMultiLevel && header.subHeaders.length === 0);
  // A group with no resize handle of its own continues the line its edge
  // leaf draws through the group row.
  const groupLineEdge =
    isGroup && !column.getCanResize()
      ? getDataGridHeaderLineEdge(table, props.tableLayout, lastLeaf) === 'end'
        ? 'end'
        : getDataGridHeaderLineEdge(table, props.tableLayout, firstLeaf) ===
            'start'
          ? 'start'
          : null
      : null;
  const hasColumnDividers =
    !!props.tableLayout?.cellBorder || !!props.tableLayout?.columnsResizable;
  const headerCellSpacing = headerCellSpacingVariants({
    size: props.tableLayout?.dense ? 'dense' : 'default',
  });

  const sortDirection = column.getIsSorted();

  return (
    <th
      ref={dndRef}
      // One colgroup holds every col, so a group or span is a col header
      // whose colSpan carries its reach; colgroup would claim every column.
      scope="col"
      colSpan={colSpan > 1 ? colSpan : undefined}
      rowSpan={header.rowSpan > 1 ? header.rowSpan : undefined}
      aria-sort={
        sortDirection === 'asc'
          ? 'ascending'
          : sortDirection === 'desc'
            ? 'descending'
            : column.getCanSort()
              ? 'none'
              : undefined
      }
      aria-colindex={
        props.tableLayout?.cellSelection ? firstLeaf.getIndex() + 1 : undefined
      }
      data-col-id={column.id}
      data-header-id={header.id}
      // TanStack's header.depth runs 1 to n; the row's depth is 0-based.
      data-header-depth={header.headerGroup?.depth}
      data-group={isGroup || undefined}
      data-merged={header.rowSpan > 1 || undefined}
      data-span={isSpan ? colSpan : undefined}
      style={{
        ...(props.tableLayout?.width === 'fixed' &&
          !props.tableLayout?.columnsResizable && {
            width: size,
          }),
        ...(props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          (isGroup || isSpan
            ? {
                // Sticky offset from the edge leaf on the pinned side; the
                // width is this family's share of the group, or the span's.
                ...getPinningStyles(isPinned === 'end' ? lastLeaf : firstLeaf),
                width: size,
              }
            : getPinningStyles(column, props.tableLayout))),
        // A sticky child does not ride a sticky ancestor: under a sticky
        // header the pinned cell's own position:sticky (horizontal) opts it
        // out of the thead's vertical stickiness, and the corner scrolls
        // away while its non-positioned siblings stick. Pin both axes on
        // the cell itself.
        ...(props.tableLayout?.headerSticky && isPinned && { top: 0 }),
        ...(props.tableLayout?.columnsResizable && {
          width: getDataGridHeadCellSizeVar(header, coveredHeaders),
        }),
        ...(dndStyle ? dndStyle : null),
      }}
      data-pinned={isPinned || undefined}
      data-outer-pinned-col={
        isFirstStartPinned ? 'start' : isLastEndPinned ? 'end' : undefined
      }
      data-last-col={
        isLastStartPinned ? 'start' : isFirstEndPinned ? 'end' : undefined
      }
      className={cn(
        'group/column-header relative h-10 text-left align-middle font-medium text-foreground rtl:text-right [&:has([role=checkbox])]:pe-0',
        headerCellSpacing,
        isBanded && 'align-bottom',
        props.tableLayout?.headerBackground && 'bg-muted',
        props.tableLayout?.cellBorder && 'border-e',
        // Multi-level rows end on different columns, so each cell checks
        // its own last leaf instead of the row's last-child rule.
        props.tableLayout?.cellBorder &&
          isMultiLevel &&
          edges.isLast &&
          'border-e-0',
        // The resize filler column follows the center group, and a border on
        // the last center cell would float against that empty strip.
        props.tableLayout?.cellBorder &&
          props.tableLayout?.columnsResizable &&
          // With end-pinned columns but no pin affordance, the pinned edge
          // draws no separator of its own; keep the border then.
          (props.tableLayout?.columnsPinnable ||
            !hasDataGridTableRightPinnedColumns(table)) &&
          !isPinned &&
          lastLeaf.getIsLastColumn('center') &&
          'border-e-0',
        // A group's own bottom border is the rule spanning exactly its
        // leaves, drawn whatever headerBorder says. With no column lines it
        // would fuse with the next group's, so an inset rule replaces it.
        isGroup && (hasColumnDividers ? 'border-b' : 'border-b-transparent'),
        props.tableLayout?.columnsResizable &&
          resizeColumn.getCanResize() &&
          (isPinned ? 'overflow-hidden' : 'overflow-visible'),
        /* Clears the last column's end-edge resize handle. An end-pinned
           column's handle sits at its start edge instead, and the padding
           would only push a centred label off-centre and clip it. */
        props.tableLayout?.columnsResizable &&
          resizeColumn.getCanResize() &&
          edges.isLast &&
          isPinned !== 'end' &&
          'pe-8',
        props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          cn(
            'data-pinned:isolate data-pinned:bg-muted',
            /* No rule here may reach the resize handle: it sits outside the
               handle's own cn(), so the onChange resize line could not undo
               it. The handle decides its own line. */
            '[&[data-pinned=end][data-last-col=end]]:shadow-[inset_calc(1px*var(--data-grid-dir,1))_0_0_0_var(--border)] [&[data-pinned=start][data-last-col=start]]:shadow-[inset_calc(-1px*var(--data-grid-dir,1))_0_0_0_var(--border)]'
          ),
        header.column.columnDef.meta?.headerClassName,
        edges.isFirst || edges.isLast ? props.tableClassNames?.edgeCell : ''
      )}
    >
      {isBanded ? (
        // The band is the leaf cell's content box (its height less the
        // header border). Fixed layout keeps nowrap content truncating; the
        // band is not positioned, so the resize handle still spans the th.
        <div
          data-slot="data-grid-table-head-cell-band"
          className={cn(
            'table w-full table-fixed',
            props.tableLayout?.dense
              ? props.tableLayout?.headerBorder
                ? 'h-[calc(--spacing(8)-1px)]'
                : 'h-8'
              : props.tableLayout?.headerBorder
                ? 'h-[calc(--spacing(10)-1px)]'
                : 'h-10'
          )}
        >
          <div className="table-cell align-middle">{children}</div>
        </div>
      ) : (
        children
      )}
      {isGroup && !hasColumnDividers ? (
        <span
          aria-hidden="true"
          data-slot="data-grid-table-head-group-rule"
          className={cn(
            'pointer-events-none absolute h-px bg-border',
            // On the cell's last pixel row: over the transparent header
            // border when there is one, as the border-b rule paints.
            props.tableLayout?.headerBorder ? '-bottom-px' : 'bottom-0',
            props.tableLayout?.dense ? 'inset-x-2' : 'inset-x-3'
          )}
        />
      ) : null}
      {groupLineEdge ? (
        <span
          aria-hidden="true"
          data-slot="data-grid-table-head-divider"
          className={cn(
            'pointer-events-none absolute inset-y-0 w-px bg-border',
            groupLineEdge === 'end' ? 'end-0' : 'start-0'
          )}
        />
      ) : null}
    </th>
  );
};

const DataGridTableHeadRowCell = <TData extends object>({
  children,
  header,
  coveredHeaders = [],
  dndRef,
  dndStyle,
}: {
  children: ReactNode;
  header: Header<DataGridFeatures, TData, unknown>;
  /** Headers this cell spans through meta.headerColSpan; they render none. */
  coveredHeaders?: Header<DataGridFeatures, TData, unknown>[];
  dndRef?: React.Ref<HTMLTableCellElement>;
  dndStyle?: CSSProperties;
}) => {
  const { props, table } = useDataGrid<TData>();
  // Pinned offsets and the span width are read from sizing state.
  useDataGridAtom(table.atoms.columnSizing);

  return renderDataGridTableHeadRowCellView<TData>({
    children,
    header,
    coveredHeaders,
    dndRef,
    dndStyle,
    props,
    table,
  });
};

/**
 * TanStack's own default, restated here on purpose.
 *
 * v8 merged each feature's default table options into `table.options`, so
 * reading `table.options.columnResizeMode` gave you `"onEnd"` even when the
 * consumer never set it. v9 resolves feature defaults internally and leaves
 * the option `undefined` on the instance, so the old `?? table.options...`
 * fallback quietly produced `undefined` - and every grid that had not opted
 * into a mode explicitly lost the onEnd drag session: no cursor lock, no
 * vertical indicator, and an immediate commit instead of a deferred one.
 */
const DATA_GRID_DEFAULT_COLUMN_RESIZE_MODE = 'onEnd' as const;

const getDataGridColumnResizeMode = (
  layoutMode: 'onChange' | 'onEnd' | undefined,
  tableMode: 'onChange' | 'onEnd' | undefined
) => layoutMode ?? tableMode ?? DATA_GRID_DEFAULT_COLUMN_RESIZE_MODE;

const renderDataGridTableHeadRowCellResize = <TData extends object>({
  column,
  handleMouseDown,
  handleTouchStart,
  isPinned,
  props,
  isLastVisibleColumn,
  hidesLastCenterLine,
  isResizeModeOnEnd,
}: {
  column: Column<DataGridFeatures, TData, unknown>;
  handleMouseDown: (event: ReactMouseEvent<HTMLElement>) => void;
  handleTouchStart: (event: ReactTouchEvent<HTMLElement>) => void;
  isPinned: ReturnType<Column<DataGridFeatures, TData, unknown>['getIsPinned']>;
  props: DataGridLayoutProps<TData>;
  isLastVisibleColumn: boolean;
  hidesLastCenterLine: boolean | undefined;
  isResizeModeOnEnd: boolean;
}) => {
  return (
    // A span, deliberately: consumers stretch end-aligned header CONTENT
    // with `[&>div]:w-full` on headerClassName, and that compiled child
    // selector (0,1,1) beats the handle's own w-5 (0,1,0) - a div handle
    // then covers the whole cell and swallows the menu click. Hardening
    // w-5 with ! was rejected: the tag change removes the fight instead
    // of escalating it.
    <span
      data-slot="data-grid-table-resize-handle"
      // Ploutizo: the keyboard can reach the handle and reset the width.
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${column.id} column`}
      tabIndex={0}
      onDoubleClick={() => column.resetSize()}
      onMouseDown={handleMouseDown}
      onTouchStart={handleTouchStart}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          column.resetSize();
        }
      }}
      className={cn(
        'absolute top-0 z-10 flex h-full cursor-col-resize touch-none select-none',
        isPinned === 'end'
          ? cn(
              // An end-pinned column grows from its START edge (its end is
              // anchored), so the handle lives there, inside the sticky
              // cell.
              'start-0 w-5 justify-start',
              props.tableLayout?.columnsPinnable
                ? 'before:hidden'
                : 'before:absolute before:inset-y-0 before:start-0 before:w-px before:bg-border'
            )
          : isLastVisibleColumn
            ? 'end-0 w-5 justify-end before:hidden'
            : isPinned
              ? cn(
                  // A pinned column is sticky, so the handle sits inside the
                  // cell instead of straddling the boundary, where the next
                  // sticky cell would paint over it.
                  'end-0 w-5 justify-end',
                  // With the pin affordance on, the pinned edge already draws
                  // its own separator and a resize line would double it. But
                  // pinning is also usable purely as an ordering lock, with no
                  // affordance and no separator -- and there this line is the
                  // only thing marking the edge, so hiding it left a resizable
                  // column showing a resize cursor and no indicator at all.
                  props.tableLayout?.columnsPinnable
                    ? 'before:hidden'
                    : 'before:absolute before:inset-y-0 before:end-0 before:w-px before:bg-border'
                )
              : cn(
                  '-end-2 w-5 justify-center',
                  // With cell borders on, the th border-e already marks every
                  // boundary and this always-on line would double it; the wide
                  // hit area and resize cursor stay. end-2 cancels the
                  // handle's -end-2 overhang, so the line paints on the
                  // cell's last pixel column, where a th border-e paints.
                  props.tableLayout?.cellBorder || hidesLastCenterLine
                    ? 'before:hidden'
                    : 'before:absolute before:inset-y-0 before:end-2 before:w-px before:bg-border'
                ),
        column.getIsResizing() &&
          (isResizeModeOnEnd
            ? 'opacity-100'
            : isLastVisibleColumn && isPinned !== 'end'
              ? 'opacity-100 before:absolute before:inset-y-0 before:end-0 before:block before:w-0.5 before:bg-primary'
              : isPinned
                ? 'opacity-100 before:block before:w-0.5 before:bg-primary'
                : cn(
                    // Positioned explicitly: under cellBorder the resting
                    // line is hidden and unpositioned.
                    'opacity-100 before:absolute before:inset-y-0 before:block before:w-0.5 before:bg-primary',
                    // A th border-e ends the padding box 1px inside the
                    // cell edge, so the line moves out by that pixel.
                    props.tableLayout?.cellBorder && !hidesLastCenterLine
                      ? 'before:end-[calc(--spacing(2)-1px)]'
                      : 'before:end-2'
                  ))
      )}
    />
  );
};

const DataGridTableHeadRowCellResize = <TData extends object>({
  header,
}: {
  header: Header<DataGridFeatures, TData, unknown>;
}) => {
  const { props, table, autoSize } = useDataGrid<TData>();
  // Re-renders as a drag starts and ends, for column.getIsResizing() below.
  useDataGridAtom(
    table.atoms.columnResizing,
    (resizing) => resizing?.isResizingColumn
  );
  const { column } = header;
  // A group's handle sits on its edge leaf's boundary: the last leaf, or
  // the first for an end-pinned group, which resizes from its start edge.
  const leafColumns = getDataGridHeaderLeafColumns(header);
  const isPinned = (leafColumns[0] ?? column).getIsPinned();
  const edgeColumn =
    (isPinned === 'end'
      ? leafColumns[0]
      : leafColumns[leafColumns.length - 1]) ?? column;
  const isLastVisibleColumn = getDataGridTableColumnEdges(
    table,
    edgeColumn.id
  ).isLast;
  // Under columnsPinnable the first end-pinned cell draws the seam's
  // separator, so the last center column drops its own line, as the last
  // visible column and cellBorder grids already do. Not a th selector: the
  // cells between the groups vary by renderer, and a hide set outside this
  // cn() would also kill the onChange resize line.
  const hidesLastCenterLine =
    props.tableLayout?.columnsPinnable &&
    edgeColumn.getIsLastColumn('center') &&
    hasDataGridTableRightPinnedColumns(table);
  const isResizeModeOnEnd =
    getDataGridColumnResizeMode(
      props.tableLayout?.columnsResizeMode,
      table.options.columnResizeMode
    ) === 'onEnd';
  const stopResizeSessionRef = useRef<(() => void) | undefined>(undefined);

  // End a live drag if the handle unmounts mid-resize so document listeners
  // and the app-wide col-resize cursor don't outlive the grid.
  useEffect(() => {
    return () => {
      stopResizeSessionRef.current?.();
      stopResizeSessionRef.current = undefined;
    };
  }, []);

  const handleMouseDown = (event: ReactMouseEvent<HTMLElement>) => {
    // Only the primary button starts a resize; guard before preventDefault so
    // right-click still opens the context menu.
    if (event.button !== 0) return;

    event.preventDefault();
    event.stopPropagation();

    stopResizeSessionRef.current?.();
    stopResizeSessionRef.current = startDataGridColumnResizeOnEnd(
      event,
      header,
      table,
      !isResizeModeOnEnd,
      autoSize
    );
  };

  const handleTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();

    stopResizeSessionRef.current?.();
    stopResizeSessionRef.current = startDataGridColumnResizeOnEnd(
      event,
      header,
      table,
      !isResizeModeOnEnd,
      autoSize
    );
  };

  return renderDataGridTableHeadRowCellResize<TData>({
    column,
    handleMouseDown,
    handleTouchStart,
    isPinned,
    props,
    isLastVisibleColumn,
    hidesLastCenterLine,
    isResizeModeOnEnd,
  });
};

const DataGridTableResizeIndicator = ({
  viewportNodeRef,
}: {
  viewportNodeRef: RefObject<HTMLDivElement | null>;
}) => {
  const { props, table } = useDataGrid();
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const indicatorHeadRef = useRef<HTMLDivElement | null>(null);
  // Header height is stable for the duration of a drag; caching it per
  // session avoids a forced layout (querySelector + getBoundingClientRect)
  // on every mousemove.
  const headerHeightCacheRef = useRef<{
    key: string | false;
    value: number;
  }>({ key: false, value: 0 });
  const columnResizing =
    useDataGridAtom(table.atoms.columnResizing) ?? table.state.columnResizing;
  // Absent with a bundle that leaves out columnResizingFeature.
  const resizingColumnId = columnResizing?.isResizingColumn;
  const resizeMode = getDataGridColumnResizeMode(
    props.tableLayout?.columnsResizeMode,
    table.options.columnResizeMode
  );
  const isActive = !!(
    props.tableLayout?.columnsResizable &&
    resizeMode === 'onEnd' &&
    resizingColumnId
  );

  // Positioning happens imperatively after each drag-frame render: layout
  // reads (viewport rect, thead height) and ref access belong outside render,
  // and writing styles directly avoids holding the viewport node in React
  // state, which would cost every grid a second render pass at mount.
  useLayoutEffect(() => {
    const indicator = indicatorRef.current;
    const indicatorHead = indicatorHeadRef.current;
    const viewportElement = viewportNodeRef.current;

    if (!isActive || !indicator || !indicatorHead || !resizingColumnId) return;

    const resizingHeader = table
      .getFlatHeaders()
      .find(
        (header) =>
          header.column.id === resizingColumnId ||
          header.id === resizingColumnId
      );

    if (!resizingHeader) return;

    // deltaOffset is a logical delta (already direction-adjusted); translate
    // by the physical pointer movement so the indicator follows the cursor
    // instead of mirroring it. End-pinned columns resize mirrored (see the
    // session), so the multiplier matches theirs.
    const directionMultiplier =
      (table.options.columnResizeDirection === 'rtl') !==
      (resizingHeader.column.getIsPinned() === 'end')
        ? -1
        : 1;
    const deltaOffset =
      (columnResizing?.deltaOffset ?? 0) * directionMultiplier;

    const viewportRoot =
      viewportElement ??
      indicator.closest<HTMLElement>('[data-slot="data-grid-table-viewport"]');

    // A 0 is never cached: it means the thead was not measurable yet, and
    // caching it pinned the head at its 6px floor for the whole drag.
    if (
      headerHeightCacheRef.current.key !== resizingColumnId ||
      headerHeightCacheRef.current.value <= 0
    ) {
      headerHeightCacheRef.current = {
        key: resizingColumnId,
        value:
          viewportRoot
            ?.querySelector('[data-slot="data-grid-table"] thead')
            ?.getBoundingClientRect().height ?? 0,
      };
    }

    const headerHeight = headerHeightCacheRef.current.value;
    // Anchor on the live header cell: content math (getStart) cannot place a
    // STICKY pinned column, while the DOM rect is right for every column at
    // any scroll position. The state offset and content math stay as
    // fallbacks for a header that is not in the DOM.
    // A covered leaf has no th of its own; its span's th ends on its edge.
    const spanOwnerId = [...getDataGridHeaderSpans(table)].find(([, covered]) =>
      covered.some((leaf) => leaf.id === resizingHeader.column.id)
    )?.[0];
    const headerCellElement = viewportRoot?.querySelector<HTMLElement>(
      `thead th[data-col-id="${CSS.escape(spanOwnerId ?? resizingHeader.column.id)}"]`
    );
    let indicatorLeft: number;
    if (headerCellElement && viewportRoot) {
      const anchorRect = headerCellElement.getBoundingClientRect();
      const edgeClientX =
        (table.options.columnResizeDirection === 'rtl') !==
        (resizingHeader.column.getIsPinned() === 'end')
          ? anchorRect.left
          : anchorRect.right;
      indicatorLeft = edgeClientX - viewportRoot.getBoundingClientRect().left;
    } else if (
      typeof columnResizing?.startOffset === 'number' &&
      viewportElement
    ) {
      indicatorLeft =
        columnResizing.startOffset -
        viewportElement.getBoundingClientRect().left;
    } else {
      indicatorLeft = resizingHeader.getStart() + resizingHeader.getSize();
    }

    indicator.style.left = `${indicatorLeft}px`;
    indicator.style.transform = `translateX(${deltaOffset}px)`;
    indicatorHead.style.height = `${Math.max(headerHeight, 6)}px`;
  });

  if (!isActive) return null;

  return (
    <div
      ref={indicatorRef}
      aria-hidden="true"
      data-slot="data-grid-table-resize-indicator"
      className="pointer-events-none absolute inset-y-0 z-50"
    >
      <div className="absolute inset-y-0 left-0 w-px -translate-x-1/2 bg-primary/85" />
      <div
        ref={indicatorHeadRef}
        className="absolute top-0 left-0 -translate-x-1/2 rounded-b-sm bg-primary shadow-xs"
        style={{ width: 5 }}
      />
    </div>
  );
};

const DataGridTableRowSpacer = () => (
  <tbody
    aria-hidden="true"
    className="h-2"
    data-slot="data-grid-table-body-spacer"
  ></tbody>
);

const DataGridTableBody = ({ children }: { children: ReactNode }) => {
  const { props } = useDataGrid();

  return (
    <tbody
      data-slot="data-grid-table-body"
      className={cn(
        props.tableLayout?.rowRounded && '[&_td:first-child]:rounded-l-lg',
        props.tableLayout?.rowRounded && '[&_td:last-child]:rounded-r-lg',
        props.tableClassNames?.body
      )}
    >
      {children}
    </tbody>
  );
};

const DataGridTableFoot = ({ children }: { children: ReactNode }) => {
  const { props } = useDataGrid();
  return (
    <tfoot
      data-slot="data-grid-table-foot"
      className={cn(
        // The rule between the body and the footer. It used to be drawn by the
        // last body row through an ancestor :has(), which made every style
        // invalidation re-match the whole grid.
        props.tableLayout?.rowBorder && '[&>tr:first-child>td]:border-t',
        props.tableClassNames?.footer
      )}
    >
      {children}
    </tfoot>
  );
};

const DataGridTableFootRow = ({ children }: { children: ReactNode }) => {
  const { props, table } = useDataGrid();
  const footRowBottomBorderClasses = '[&:not(:last-child)>td]:border-b';

  return (
    <tr
      data-slot="data-grid-table-foot-row"
      className={cn(
        props.tableLayout?.footerBackground &&
          'bg-muted/40 dark:bg-[color:var(--data-grid-surface,var(--data-grid-card-surface,var(--background)))]',
        props.tableLayout?.rowBorder && footRowBottomBorderClasses,
        props.tableLayout?.cellBorder && '*:last:border-e-0',
        // The fill foot cell is the :last child, so the rule above only
        // strips the filler; the real last cell needs the same treatment or
        // its border floats into the strip while thead and tbody suppress
        // theirs. Same pin-affordance gate as the cell-level suppressors.
        props.tableLayout?.cellBorder &&
          props.tableLayout?.columnsResizable &&
          (props.tableLayout?.columnsPinnable ||
            !hasDataGridTableRightPinnedColumns(table)) &&
          '[&>td:has(+td[data-slot=data-grid-table-fill-foot-cell])]:border-e-0'
      )}
    >
      {children}
      <DataGridTableFillFootCell />
    </tr>
  );
};

const DataGridTableFootRowCell = ({
  children,
  colSpan,
  className,
}: {
  children?: ReactNode;
  colSpan?: number;
  className?: string;
}) => {
  const { props } = useDataGrid();
  const spacing = footerCellSpacingVariants({
    size: props.tableLayout?.dense ? 'dense' : 'default',
  });
  return (
    <td
      colSpan={colSpan}
      className={cn(
        'align-middle font-medium text-secondary-foreground/80',
        spacing,
        props.tableLayout?.footerBackground &&
          'bg-muted/40 dark:bg-[color:var(--data-grid-surface,var(--data-grid-card-surface,var(--background)))]',
        props.tableLayout?.cellBorder && 'border-e',
        className
      )}
    >
      {children}
    </td>
  );
};

const DataGridTableBodyRowSkeleton = ({
  children,
}: {
  children: ReactNode;
}) => {
  const { props } = useDataGrid();

  return (
    <tr
      className={cn(
        'hover:bg-muted/40 data-[state=selected]:bg-muted/50',
        props.onRowClick && 'cursor-pointer',
        !props.tableLayout?.stripped &&
          props.tableLayout?.rowBorder &&
          'border-b border-border [&:not(:last-child)>td]:border-b',
        props.tableLayout?.cellBorder && '*:last:border-e-0',
        props.tableLayout?.stripped &&
          'odd:bg-muted/90 hover:bg-transparent odd:hover:bg-muted',
        props.tableClassNames?.bodyRow
      )}
    >
      {children}
    </tr>
  );
};

const renderDataGridTableBodyRowSkeletonCell = <TData extends object>({
  children,
  column,
  props,
  table,
}: {
  children: ReactNode;
  column: Column<DataGridFeatures, TData, unknown>;
  props: DataGridLayoutProps<TData>;
  table: DataGridTableInstance<TData>;
}) => {
  const isPinned = column.getIsPinned();
  const isLastStartPinned =
    isPinned === 'start' && column.getIsLastColumn('start');
  const isFirstEndPinned = isPinned === 'end' && column.getIsFirstColumn('end');
  const edges = getDataGridTableColumnEdges(table, column.id);
  const bodyCellSpacing = bodyCellSpacingVariants({
    size: props.tableLayout?.dense ? 'dense' : 'default',
  });

  return (
    <td
      style={{
        ...(props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          getPinningStyles(column, props.tableLayout)),
        ...(props.tableLayout?.columnsResizable && {
          width: `calc(var(--col-${column.id}-size) * 1px)`,
        }),
      }}
      data-pinned={isPinned || undefined}
      data-last-col={
        isLastStartPinned ? 'start' : isFirstEndPinned ? 'end' : undefined
      }
      className={cn(
        'align-middle',
        bodyCellSpacing,
        props.tableLayout?.cellBorder && 'border-e',
        props.tableLayout?.cellBorder &&
          props.tableLayout?.columnsResizable &&
          // With end-pinned columns but no pin affordance, the pinned edge
          // draws no separator of its own; keep the border then.
          (props.tableLayout?.columnsPinnable ||
            !hasDataGridTableRightPinnedColumns(table)) &&
          !column.getIsPinned() &&
          column.getIsLastColumn('center') &&
          'border-e-0',
        props.tableLayout?.columnsResizable &&
          column.getCanResize() &&
          'truncate',
        column.columnDef.meta?.cellClassName,
        props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          'data-pinned:isolate data-pinned:bg-[color:var(--data-grid-surface,var(--data-grid-card-surface,var(--background)))] [&[data-pinned=end][data-last-col=end]]:shadow-[inset_calc(1px*var(--data-grid-dir,1))_0_0_0_var(--border)] [&[data-pinned=start][data-last-col=start]]:shadow-[inset_calc(-1px*var(--data-grid-dir,1))_0_0_0_var(--border)]',
        edges.isFirst || edges.isLast ? props.tableClassNames?.edgeCell : ''
      )}
    >
      {children}
    </td>
  );
};

const DataGridTableBodyRowSkeletonCell = <TData extends object>({
  children,
  column,
}: {
  children: ReactNode;
  column: Column<DataGridFeatures, TData, unknown>;
}) => {
  const { props, table } = useDataGrid<TData>();
  return renderDataGridTableBodyRowSkeletonCell<TData>({
    children,
    column,
    props,
    table,
  });
};

const renderDataGridTableBodyRow = <TData extends object>({
  children,
  row,
  pinnedBoundary,
  rowRef,
  dndRef,
  dndStyle,
  dndDragging,
  dataIndex,
  context,
}: {
  children: ReactNode;
  row: Row<DataGridFeatures, TData>;
  pinnedBoundary?: DataGridTablePinnedBoundary;
  rowRef?: React.Ref<HTMLTableRowElement>;
  dndRef?: React.Ref<HTMLTableRowElement>;
  dndStyle?: CSSProperties;
  dndDragging?: boolean;
  dataIndex?: number;
  context: DataGridContextProps<TData>;
}) => {
  const { props, table } = context;
  const isRowPinned = row.getIsPinned();
  const rowStatus = props.getRowStatus?.(row.original);

  const bodyRowBottomBorderClasses = '[&:not(:last-child)>td]:border-b';

  return (
    <tr
      ref={(node) => {
        assignRef(rowRef, node);
        assignRef(dndRef, node);
      }}
      style={{ ...(dndStyle ? dndStyle : null) }}
      data-state={
        table.options.enableRowSelection && row.getIsSelected()
          ? 'selected'
          : undefined
      }
      data-index={dataIndex}
      data-row-id={row.id}
      data-depth={row.depth || undefined}
      data-row-pinned={isRowPinned || undefined}
      data-row-pinned-boundary={pinnedBoundary}
      data-row-status={rowStatus}
      // Style the dragged row's slot through this, never its inline style: a
      // rule matching td under an inline `cursor: grabbing` makes every inline
      // style write (the scroll area rewrites its own each scroll) restyle all
      // the cells below it, measured at 24 fps instead of 120 on 1,000 rows.
      data-dragging={dndDragging || undefined}
      // 1-based after the header row; row.index is the position in the data,
      // so the announced index stays absolute across pagination.
      aria-rowindex={
        props.tableLayout?.cellSelection ? row.index + 2 : undefined
      }
      onClick={(event) => {
        if (isDataGridPortalEvent(event)) return;
        // Through the getter, as in DataGridTableAddRow.
        context.props.onRowClick?.(row.original);
      }}
      // Ploutizo: a clickable row opens from the keyboard too.
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (event.target !== event.currentTarget) return;
        if (!context.props.onRowClick) return;
        event.preventDefault();
        context.props.onRowClick(row.original);
      }}
      tabIndex={props.onRowClick ? 0 : undefined}
      className={cn(
        'hover:bg-muted/40 data-[state=selected]:bg-muted/50',
        /* With the pin affordance on, pinned cells hide scrolled content
           behind an OPAQUE background, which also hides the row's translucent
           hover and selected tints; they get the same tints premixed over the
           background instead, the row-status treatment. Pinning used only as
           an ordering lock leaves cells transparent, so the premix would paint
           a second, different hover colour: gate it on the same flag. */
        props.tableLayout?.columnsPinnable &&
          'hover:[&>td[data-pinned]]:bg-[color-mix(in_oklab,var(--muted)_40%,var(--data-grid-surface,var(--data-grid-card-surface,var(--background))))] data-[state=selected]:[&>td[data-pinned]]:bg-[color-mix(in_oklab,var(--muted)_50%,var(--data-grid-surface,var(--data-grid-card-surface,var(--background))))]',
        props.onRowClick && 'cursor-pointer',
        // Optional CRUD indications, active only when getRowStatus is
        // wired; the warning-muted defaults yield to tableClassNames
        // overrides per status. Pinned cells must stay OPAQUE (they hide
        // scrolled content), so they get the same tint pre-mixed over the
        // background instead of inheriting the translucent row fill.
        props.getRowStatus &&
          'data-[row-status=deleted]:bg-destructive/5 data-[row-status=deleted]:opacity-60 data-[row-status=dirty]:bg-amber-500/5 data-[row-status=new]:bg-green-500/5 data-[row-status=deleted]:[&_td]:line-through',
        props.getRowStatus &&
          props.tableLayout?.columnsPinnable &&
          'data-[row-status=deleted]:[&>td[data-pinned]]:bg-[color-mix(in_oklab,var(--destructive)_5%,var(--data-grid-surface,var(--data-grid-card-surface,var(--background))))] data-[row-status=dirty]:[&>td[data-pinned]]:bg-[color-mix(in_oklab,var(--color-amber-500)_5%,var(--data-grid-surface,var(--data-grid-card-surface,var(--background))))] data-[row-status=new]:[&>td[data-pinned]]:bg-[color-mix(in_oklab,var(--color-green-500)_5%,var(--data-grid-surface,var(--data-grid-card-surface,var(--background))))]',
        rowStatus === 'new' && props.tableClassNames?.rowNew,
        rowStatus === 'dirty' && props.tableClassNames?.rowDirty,
        rowStatus === 'deleted' && props.tableClassNames?.rowDeleted,
        !props.tableLayout?.stripped &&
          props.tableLayout?.rowBorder &&
          bodyRowBottomBorderClasses,
        props.tableLayout?.cellBorder &&
          `*:last:border-e-0 ${bodyRowBottomBorderClasses}`,
        // Virtualized rows stripe by absolute row index (CSS :nth-child
        // parity flips as spacer rows resize while scrolling).
        props.tableLayout?.stripped &&
          (typeof dataIndex === 'number'
            ? cn(
                'hover:bg-transparent',
                dataIndex % 2 === 0 && 'bg-muted/90 hover:bg-muted'
              )
            : 'odd:bg-muted/90 hover:bg-transparent odd:hover:bg-muted'),
        props.tableLayout?.rowsPinnable &&
          isRowPinned &&
          'bg-muted/30 hover:bg-muted/50',
        pinnedBoundary === 'top' &&
          '[&>td]:shadow-[0_2px_0_rgba(0,0,0,0.03)] dark:[&>td]:shadow-[0_2px_0_rgba(255,255,255,0.06)]',
        // A bottom-pinned row borders scrolled content along its TOP edge,
        // so its separator shadow casts upward.
        pinnedBoundary === 'bottom' &&
          '[&>td]:shadow-[0_-2px_0_rgba(0,0,0,0.03)] dark:[&>td]:shadow-[0_-2px_0_rgba(255,255,255,0.06)]',
        props.tableLayout?.rowsPinnable &&
          isRowPinned &&
          props.tableClassNames?.rowPinned,
        props.tableClassNames?.bodyRow
      )}
    >
      {children}
    </tr>
  );
};

const DataGridTableBodyRow = <TData extends object>({
  children,
  row,
  pinnedBoundary,
  rowRef,
  dndRef,
  dndStyle,
  dndDragging,
  dataIndex,
}: {
  children: ReactNode;
  row: Row<DataGridFeatures, TData>;
  pinnedBoundary?: DataGridTablePinnedBoundary;
  rowRef?: React.Ref<HTMLTableRowElement>;
  dndRef?: React.Ref<HTMLTableRowElement>;
  dndStyle?: CSSProperties;
  dndDragging?: boolean;
  dataIndex?: number;
}) => {
  const context = useDataGrid<TData>();
  return renderDataGridTableBodyRow<TData>({
    children,
    row,
    pinnedBoundary,
    rowRef,
    dndRef,
    dndStyle,
    dndDragging,
    dataIndex,
    context,
  });
};

const DataGridTableBodyRowExpandded = <TData extends object>({
  row,
}: {
  row: Row<DataGridFeatures, TData>;
}) => {
  const { props, table } = useDataGrid();
  const expandedContent = table
    .getAllColumns()
    .find((column) => column.columnDef.meta?.expandedContent)?.columnDef
    .meta?.expandedContent;

  // Tree and grouped rows share row.getIsExpanded() with detail expansion.
  // Without a detail column there is nothing to render, and an empty <tr>
  // would break striping parity, rowBorder, and virtual row measurement.
  if (!expandedContent) return null;

  const bodyRowBottomBorderClasses = '[&:not(:last-child)>td]:border-b';

  return (
    <tr
      className={cn(props.tableLayout?.rowBorder && bodyRowBottomBorderClasses)}
    >
      <td
        colSpan={
          getDataGridTableOrderedVisibleCells(row).length +
          (props.tableLayout?.columnsResizable ? 1 : 0)
        }
      >
        {expandedContent(row.original)}
      </td>
    </tr>
  );
};

/**
 * Interactive descendants keep their own mousedown semantics: a click on a
 * button, link, editor or checkbox inside a cell must never start or replace
 * a range. One selector also covers the row-dnd grip (a button), the expand
 * toggle, and `data-cell-interactive` - the documented opt-out for custom
 * widgets built from elements the tag list cannot know about.
 */
const isDataGridCellInteractiveTarget = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest(
    'button, a, input, select, textarea, [contenteditable], [role="checkbox"], [data-cell-interactive], [data-slot="data-grid-table-row-expand"], [data-slot="data-grid-cell-fill-handle"]'
  ) != null;

const DataGridTableBodyRowCell = <TData extends object>({
  children,
  cell,
  dndRef,
  dndStyle,
  columnIndex,
}: {
  children: ReactNode;
  cell: Cell<DataGridFeatures, TData, unknown>;
  dndRef?: React.Ref<HTMLTableCellElement>;
  dndStyle?: CSSProperties;
  /** Center-column index under column virtualization; data-column-index. */
  columnIndex?: number;
}) => {
  const { props, table, gridId } = useDataGrid();

  const { column, row } = cell;
  const isPinned = column.getIsPinned();
  const isLastStartPinned =
    isPinned === 'start' && column.getIsLastColumn('start');
  const isFirstEndPinned = isPinned === 'end' && column.getIsFirstColumn('end');
  const edges = getDataGridTableColumnEdges(table, column.id);
  const bodyCellSpacing = bodyCellSpacingVariants({
    size: props.tableLayout?.dense ? 'dense' : 'default',
  });

  // The atom check backs up the flag: consumers may hand the grid a leaner
  // bundle without cellSelectionFeature, and the flag alone must not make the
  // renderer call prototype APIs that were never assigned.
  const cellSelectionOn =
    !!props.tableLayout?.cellSelection && table.atoms.cellSelection != null;
  const rangeSelectionOn =
    cellSelectionOn && props.tableLayout?.cellSelectionMode !== 'single';

  const renderTd = (
    selection: ReturnType<typeof getDataGridCellSelectionCellAttrs> | null
  ) => (
    <td
      ref={dndRef}
      // The id is what the controller's aria-activedescendant points at, so
      // a screen reader tracks the focused cell through the container-focus
      // model.
      id={
        cellSelectionOn
          ? `${gridId}c-${toDataGridDomId(row.id)}-${toDataGridDomId(column.id)}`
          : undefined
      }
      aria-colindex={cellSelectionOn ? column.getIndex() + 1 : undefined}
      style={{
        ...(props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          getPinningStyles(column, props.tableLayout)),
        // Paint containment clips at the padding edge, which would erase
        // the ::before selection chrome on pinned cells.
        ...(cellSelectionOn ? { contain: undefined } : null),
        ...(props.tableLayout?.columnsResizable && {
          width: `calc(var(--col-${column.id}-size) * 1px)`,
        }),
        ...(dndStyle ? dndStyle : null),
      }}
      data-pinned={isPinned || undefined}
      data-last-col={
        isLastStartPinned ? 'start' : isFirstEndPinned ? 'end' : undefined
      }
      data-cell-status={props.getCellStatus?.(row.original, column.id)}
      data-column-index={columnIndex}
      {...(selection ? selection : null)}
      onMouseDown={
        selection
          ? (event) => {
              if (event.button !== 0 || isDataGridPortalEvent(event)) return;
              if (isDataGridCellInteractiveTarget(event.target)) {
                // A modifier click is a SELECTION gesture even on a control:
                // Shift extends and Ctrl/Cmd adds, exactly as on a plain
                // cell, so no column is unreachable for ranges.
                if (
                  rangeSelectionOn &&
                  (event.shiftKey || event.metaKey || event.ctrlKey) &&
                  cell.getCanSelect()
                ) {
                  event.preventDefault();
                  cell.getSelectionStartHandler()(event);
                  return;
                }
                // The press starts the range session exactly like a plain
                // cell: the cell focuses, a drag extends from it, and a
                // motionless press still ends in the control's own click
                // (this is why drag releases are squelched upstream, in the
                // controller, once a drag actually grew the range).
                if (cell.getCanSelect()) {
                  if (rangeSelectionOn) {
                    cell.getSelectionStartHandler()(event);
                  } else {
                    table.setFocusedCell(row.id, column.id);
                  }
                }
                return;
              }
              if (!rangeSelectionOn) {
                // Single mode: every gesture collapses to the one cell.
                if (cell.getCanSelect()) {
                  table.setFocusedCell(row.id, column.id);
                }
                return;
              }
              cell.getSelectionStartHandler()(event);
            }
          : undefined
      }
      onMouseEnter={
        rangeSelectionOn
          ? (event) => {
              if (isDataGridPortalEvent(event)) return;
              cell.getSelectionExtendHandler()(event);
            }
          : undefined
      }
      className={cn(
        'align-middle',
        bodyCellSpacing,
        // The classic edited-cell corner mark, active only when
        // getCellStatus is wired: amber for "dirty", destructive for
        // "invalid".
        props.getCellStatus &&
          "data-[cell-status]:relative data-[cell-status]:after:absolute data-[cell-status]:after:end-0 data-[cell-status]:after:top-0 data-[cell-status]:after:size-0 data-[cell-status]:after:border-s-[5px] data-[cell-status]:after:border-t-[5px] data-[cell-status]:after:border-s-transparent data-[cell-status]:after:content-[''] data-[cell-status=dirty]:after:border-t-amber-500 data-[cell-status=invalid]:after:border-t-destructive",
        props.tableLayout?.cellBorder && 'border-e',
        // Mirror of the head cell rule: no floating border against the
        // resize filler strip.
        props.tableLayout?.cellBorder &&
          props.tableLayout?.columnsResizable &&
          // With end-pinned columns but no pin affordance, the pinned edge
          // draws no separator of its own; keep the border then.
          (props.tableLayout?.columnsPinnable ||
            !hasDataGridTableRightPinnedColumns(table)) &&
          !isPinned &&
          column.getIsLastColumn('center') &&
          'border-e-0',
        props.tableLayout?.columnsResizable &&
          column.getCanResize() &&
          !cellSelectionOn &&
          'truncate',
        cell.column.columnDef.meta?.cellClassName,
        props.tableLayout?.columnsPinnable &&
          column.getCanPin() &&
          cn(
            'data-pinned:isolate data-pinned:bg-[color:var(--data-grid-surface,var(--data-grid-card-surface,var(--background)))]',
            '[&[data-pinned=start][data-last-col=start]]:shadow-[inset_calc(-1px*var(--data-grid-dir,1))_0_0_0_var(--border)]',
            '[&[data-pinned=end][data-last-col=end]]:shadow-[inset_calc(1px*var(--data-grid-dir,1))_0_0_0_var(--border)]'
          ),
        edges.isFirst || edges.isLast ? props.tableClassNames?.edgeCell : '',
        selection && dataGridCellSelectionCellClasses
      )}
    >
      {/* With cell selection on, the td must not clip (its ::before paints
          the selection chrome 1px outside the cell), so the resize
          truncation moves to an inner wrapper that clips at the same
          boundary the td used to. */}
      {cellSelectionOn &&
      props.tableLayout?.columnsResizable &&
      column.getCanResize() ? (
        <div
          className={bodyCellTruncateWrapVariants({
            size: props.tableLayout?.dense ? 'dense' : 'default',
          })}
        >
          {children}
        </div>
      ) : (
        children
      )}
      {props.tableLayout?.cellFillHandle &&
        selection?.['data-cell-edge-bottom'] &&
        selection['data-cell-edge-right'] && (
          <span
            data-slot="data-grid-cell-fill-handle"
            /* "dot" stays fully inside the cell corner; "ring" rides the
               corner point the way Sheets draws it. Either way the handle
               clamps where straddling would break: at the grid's own
               boundary (last row, last cell, a last cell followed only by
               the filler strip), where an overhang would extend the scroll
               content and clip the selection chrome, and beside a PINNED
               column, whose sticky layer (z 30) would otherwise paint over
               the straddling half - raising the handle instead would float
               it above the pinned column during horizontal scroll. */
            className={cn(
              'absolute z-10 cursor-crosshair in-data-[cell-editing]:hidden in-data-[cell-selecting]:hidden',
              props.tableLayout?.cellFillHandleVariant === 'ring'
                ? '-end-[5px] -bottom-[5px] size-[11px] rounded-full border-2 border-primary bg-background in-[td:has(+[data-slot=data-grid-table-fill-body-cell]+td[data-pinned])]:end-0 in-[td:has(+[data-slot=data-grid-table-fill-body-cell]:last-child)]:end-0 in-[td:has(+td[data-pinned])]:end-0 in-[td:last-child]:end-0 in-[tr:last-child]:bottom-0'
                : props.tableLayout?.cellFillHandleVariant === 'square'
                  ? /* Abutting the cell borders from inside: no gap and no
                       overlap, so the square cannot merge with a gridline
                       into a wider-than-tall blob, and it can never leave
                       the grid, which is why it needs no boundary clamps. */
                    'end-0 bottom-0 size-[5px] bg-primary'
                  : 'end-0 bottom-0 size-[9px] rounded-full border border-background bg-primary',
              props.tableClassNames?.cellFillHandle
            )}
          />
        )}
    </td>
  );

  if (!cellSelectionOn) return renderTd(null);

  // Per-cell subscription with a projecting selector: the atom writes once
  // per cell crossed during a drag, and shallow-comparing this tuple limits
  // the re-render to cells whose selection state actually changed.
  return (
    <Subscribe
      source={table.atoms.cellSelection}
      selector={() => getDataGridCellSelectionCellAttrs(cell)}
    >
      {(selection) => renderTd(selection)}
    </Subscribe>
  );
};

/** Ploutizo: a group's row, one cell across the table. */
const DataGridTableGroupRow = <TData extends object>({
  row,
  rowRef,
  rowIndex,
  children,
}: {
  row: Row<DataGridFeatures, TData>;
  rowRef?: React.Ref<HTMLTableRowElement>;
  rowIndex?: number;
  children: ReactNode;
}) => {
  const { props } = useDataGrid();
  return (
    <DataGridTableBodyRow row={row} rowRef={rowRef} dataIndex={rowIndex}>
      <td
        colSpan={
          getDataGridTableOrderedVisibleCells(row).length +
          (props.tableLayout?.columnsResizable ? 1 : 0)
        }
        className={cn(
          'bg-muted/50 align-middle',
          bodyCellSpacingVariants({
            size: props.tableLayout?.dense ? 'dense' : 'default',
          })
        )}
      >
        {children}
      </td>
    </DataGridTableBodyRow>
  );
};

const DataGridTableRenderedRow = <TData extends object>({
  row,
  pinnedBoundary,
  rowRef,
  rowIndex,
  centerWindow,
}: {
  row: Row<DataGridFeatures, TData>;
  pinnedBoundary?: DataGridTablePinnedBoundary;
  rowRef?: React.Ref<HTMLTableRowElement>;
  /** Virtualized list index, rendered as data-index for measureElement. */
  rowIndex?: number;
  /**
   * Column-virtualization window over the CENTER cells: only the inclusive
   * [start, end] slice renders, and each flank collapses into one colSpan
   * spacer. The spacers carry no width of their own - the colgroup stays
   * complete, so under table-fixed the browser sizes them from the col
   * elements they span and the layout cannot drift.
   */
  centerWindow?: { start: number; end: number };
}) => {
  const { props, table } = useDataGrid<TData>();
  const startVisibleCells = row.getStartVisibleCells();
  const centerVisibleCells = row.getCenterVisibleCells();
  const endVisibleCells = row.getEndVisibleCells();
  const hasRightPinnedColumns = hasDataGridTableRightPinnedColumns(table);
  const windowedCenterCells = centerWindow
    ? centerVisibleCells.slice(centerWindow.start, centerWindow.end + 1)
    : centerVisibleCells;
  const leadingSpacerSpan = centerWindow ? centerWindow.start : 0;
  const trailingSpacerSpan = centerWindow
    ? Math.max(0, centerVisibleCells.length - 1 - centerWindow.end)
    : 0;

  if (props.renderGroupRow && row.getIsGrouped()) {
    return (
      <DataGridTableGroupRow row={row} rowRef={rowRef} rowIndex={rowIndex}>
        {props.renderGroupRow(row)}
      </DataGridTableGroupRow>
    );
  }

  const body = (
    <Fragment>
      <DataGridTableBodyRow
        row={row}
        pinnedBoundary={pinnedBoundary}
        rowRef={rowRef}
        dataIndex={rowIndex}
      >
        {startVisibleCells.map(
          (cell: Cell<DataGridFeatures, TData, unknown>) => (
            <DataGridTableBodyRowCell cell={cell} key={cell.id}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </DataGridTableBodyRowCell>
          )
        )}
        {/* The spacers are the only cells added and removed on every column
            shift, so they carry no data-slot: a common `[data-slot] ~
            [data-slot]` rule (button groups) would otherwise flag every row,
            and each shift would restyle the whole grid. */}
        {leadingSpacerSpan > 0 && (
          <td
            aria-hidden="true"
            data-col-spacer="start"
            colSpan={leadingSpacerSpan}
          />
        )}
        {windowedCenterCells.map(
          (cell: Cell<DataGridFeatures, TData, unknown>, cellIndex) => (
            <DataGridTableBodyRowCell
              cell={cell}
              key={cell.id}
              columnIndex={
                centerWindow ? centerWindow.start + cellIndex : undefined
              }
            >
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </DataGridTableBodyRowCell>
          )
        )}
        {trailingSpacerSpan > 0 && (
          <td
            aria-hidden="true"
            data-col-spacer="end"
            colSpan={trailingSpacerSpan}
          />
        )}
        {props.tableLayout?.columnsResizable && hasRightPinnedColumns ? (
          <DataGridTableFillBodyCell />
        ) : null}
        {endVisibleCells.map((cell: Cell<DataGridFeatures, TData, unknown>) => (
          <DataGridTableBodyRowCell cell={cell} key={cell.id}>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </DataGridTableBodyRowCell>
        ))}
        {props.tableLayout?.columnsResizable && !hasRightPinnedColumns ? (
          <DataGridTableFillBodyCell />
        ) : null}
      </DataGridTableBodyRow>
      {row.getIsExpanded() && <DataGridTableBodyRowExpandded row={row} />}
    </Fragment>
  );

  return props.renderBodyRow ? props.renderBodyRow(row.original, body) : body;
};

const DataGridTableEmpty = () => {
  const { i18n, table, props } = useDataGrid();
  const stopObserverRef = useRef<(() => void) | null>(null);
  const visibleColumnCount =
    getDataGridTableOrderedVisibleColumns(table).length +
    (props.tableLayout?.columnsResizable ? 1 : 0);

  // The cell spans the whole table, so on a table wider than its scroll
  // viewport text-center lands off-screen. A sticky box sized to the
  // viewport centres the message on what is visible. It is sized only
  // while the table overflows, so it can never widen the table itself.
  const handleMessageRef = useCallback((node: HTMLDivElement | null) => {
    stopObserverRef.current?.();
    stopObserverRef.current = null;
    if (!node || typeof ResizeObserver === 'undefined') return;

    const scrollViewport =
      getDataGridScrollAreaViewport(node) ??
      node.closest('[data-slot="data-grid-table-viewport"]')?.parentElement;
    if (!scrollViewport) return;

    const measure = () => {
      const overflows =
        scrollViewport.scrollWidth > scrollViewport.clientWidth + 0.5;
      node.style.width = overflows ? `${scrollViewport.clientWidth}px` : '';
    };
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(scrollViewport);
    const tableNode = node.closest('table');
    if (tableNode) observer.observe(tableNode);
    stopObserverRef.current = () => observer.disconnect();
  }, []);

  return (
    <tr>
      <td
        colSpan={Math.max(visibleColumnCount, 1)}
        className="py-6 text-center text-sm text-muted-foreground"
      >
        <div
          ref={handleMessageRef}
          data-slot="data-grid-table-empty"
          className="sticky start-0"
        >
          {props.emptyMessage || i18n.labels.empty}
        </div>
      </td>
    </tr>
  );
};

const DataGridTableLoader = () => {
  const { i18n, props } = useDataGrid();

  return (
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
      <div className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm leading-none font-medium text-muted-foreground">
        <Spinner className="size-5 opacity-60" />
        {props.loadingMessage || i18n.labels.loading}
      </div>
    </div>
  );
};

const DataGridTableRowPin = <TData extends object>({
  row,
}: {
  row: Row<DataGridFeatures, TData>;
}) => {
  const { i18n } = useDataGrid();
  const isPinned = row.getIsPinned();

  return (
    <button
      type="button"
      aria-label={isPinned ? i18n.labels.unpinRow : i18n.labels.pinRow}
      onClick={(event) => {
        // Pinning must not bubble into the row's onRowClick handler.
        event.stopPropagation();

        if (isPinned) {
          row.pin(false);
        } else {
          row.pin('top');
        }
      }}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground',
        isPinned && 'text-primary hover:text-primary/80'
      )}
    >
      {isPinned ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          stroke="none"
        >
          <path d="M16 2l4.585 4.586-2.122 2.121L17.05 7.293l-3.535 3.536 1.413 5.658-2.12 2.121-4.244-4.243L4.322 18.6l-1.414-1.41 4.242-4.244-4.243-4.243 2.122-2.121 5.656 1.414 3.536-3.536-1.414-1.414z" />
        </svg>
      ) : (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="12" y1="17" x2="12" y2="22" />
          <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6h1a2 2 0 000-4H8a2 2 0 000 4h1v4.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24z" />
        </svg>
      )}
    </button>
  );
};

/**
 * Selection cell.
 *
 * Selection is read through `row.getIsSelected()`, a builder call on a row
 * that keeps its identity across renders. A consumer's compiled component
 * around this checkbox caches it against that row and never renders it
 * again, which shows up as checkboxes that do not respond to clicks.
 * Subscribing to the row-selection atom makes selection a dependency of its
 * own. Note the standalone `Subscribe` rather than `table.Subscribe`: inside a
 * cell template the `table` handed to the column def is the core `Table`, which
 * has no `Subscribe` attached.
 */
const DataGridTableRowSelect = <TData extends object>({
  row,
}: {
  row: Row<DataGridFeatures, TData>;
}) => {
  const { i18n } = useDataGrid();
  return (
    <Subscribe source={row.table.atoms.rowSelection}>
      {() => (
        <>
          <Checkbox
            checked={row.getIsSelected()}
            indeterminate={row.getIsSomeSelected() && !row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            onClick={(event) => {
              // Selection must not bubble into the row's onRowClick handler.
              event.stopPropagation();
            }}
            aria-label={i18n.labels.selectRow}
            className="align-[inherit]"
          />
        </>
      )}
    </Subscribe>
  );
};

const DataGridTableRowSelectAll = () => {
  const { i18n, table, recordCount, isLoading } = useDataGrid();

  // `getIsSomePageRowsSelected()` means "at least one" in v9, where v8 meant
  // "some but not all", so the all-selected case has to be excluded explicitly
  // or the header checkbox stays indeterminate once every row is checked.
  return (
    <Subscribe source={table.atoms.rowSelection}>
      {() => {
        const isAllSelected = table.getIsAllPageRowsSelected();
        const isSomeSelected = table.getIsSomePageRowsSelected();

        return (
          <Checkbox
            checked={isAllSelected}
            indeterminate={isSomeSelected && !isAllSelected}
            // Not `disabled` while loading: that takes the focus off it.
            disabled={!isLoading && recordCount === 0}
            aria-disabled={isLoading || undefined}
            onCheckedChange={(value) => {
              if (!isLoading) table.toggleAllPageRowsSelected(!!value);
            }}
            aria-label={i18n.labels.selectAll}
            className="align-[inherit] aria-disabled:pointer-events-none aria-disabled:opacity-50"
          />
        );
      }}
    </Subscribe>
  );
};

const DataGridTableRowExpand = <TData extends object>({
  row,
  indent = 20,
  className,
  children,
}: {
  row: Row<DataGridFeatures, TData>;
  /** Horizontal offset in px applied per tree depth level. */
  indent?: number;
  className?: string;
  /** Custom toggle icon; replaces the default chevron. */
  children?: ReactNode;
}) => {
  const { i18n, props } = useDataGrid();
  const isExpanded = row.getIsExpanded();
  const controlSize = props.tableLayout?.dense ? 'size-6' : 'size-7';

  return (
    <span
      data-slot="data-grid-table-row-expand"
      style={getDataGridTreeIndentStyle(row, indent)}
      className={cn(
        'inline-flex shrink-0 items-center ps-(--data-grid-tree-padding) align-middle',
        className
      )}
    >
      {row.getCanExpand() ? (
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-label={
            isExpanded ? i18n.labels.collapseRow : i18n.labels.expandRow
          }
          onClick={(event) => {
            // Expansion must not bubble into the row's onRowClick handler.
            event.stopPropagation();
            row.toggleExpanded();
          }}
          className={cn(
            'inline-flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground',
            controlSize
          )}
        >
          {children ?? (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="transition-transform duration-200 in-aria-[expanded=false]:-rotate-90 rtl:in-aria-[expanded=false]:rotate-90"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          )}
        </button>
      ) : (
        // Leaf spacer: compact by design so leaf content sits near the
        // parent label instead of a full toggle width deeper.
        <span aria-hidden="true" className="w-2 shrink-0" />
      )}
    </span>
  );
};

const DataGridTableBodyRows = <TData extends object>({
  table,
}: {
  table: DataGridTableInstance<TData>;
}) => {
  const { i18n, isLoading, props } = useDataGrid();
  const pagination = table.state.pagination;

  if (isLoading && props.loadingMode === 'skeleton' && pagination?.pageSize) {
    const leftVisibleColumns = table.getStartVisibleLeafColumns();
    const centerVisibleColumns = table.getCenterVisibleLeafColumns();
    const rightVisibleColumns = table.getEndVisibleLeafColumns();
    const hasRightPinnedColumns = hasDataGridTableRightPinnedColumns(table);

    return (
      <>
        {Array.from({ length: pagination.pageSize }).map((_, rowIndex) => (
          <DataGridTableBodyRowSkeleton key={rowIndex}>
            {[...leftVisibleColumns, ...centerVisibleColumns].map((column) => (
              <DataGridTableBodyRowSkeletonCell column={column} key={column.id}>
                {column.columnDef.meta?.skeleton}
              </DataGridTableBodyRowSkeletonCell>
            ))}
            {props.tableLayout?.columnsResizable && hasRightPinnedColumns ? (
              <DataGridTableFillBodyCell />
            ) : null}
            {rightVisibleColumns.map((column) => (
              <DataGridTableBodyRowSkeletonCell column={column} key={column.id}>
                {column.columnDef.meta?.skeleton}
              </DataGridTableBodyRowSkeletonCell>
            ))}
            {props.tableLayout?.columnsResizable && !hasRightPinnedColumns ? (
              <DataGridTableFillBodyCell />
            ) : null}
          </DataGridTableBodyRowSkeleton>
        ))}
      </>
    );
  }

  if (isLoading && props.loadingMode === 'spinner') {
    return (
      <tr>
        <td
          // Leaves only: v9's visible flat columns include group columns.
          colSpan={
            getDataGridTableOrderedVisibleColumns(table).length +
            (props.tableLayout?.columnsResizable ? 1 : 0)
          }
          className="p-8"
        >
          <div className="flex items-center justify-center">
            <svg
              className="mr-3 -ml-1 h-5 w-5 animate-spin text-muted-foreground"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              ></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
            {props.loadingMessage || i18n.labels.loading}
          </div>
        </td>
      </tr>
    );
  }

  const resolvedRows = getDataGridTableResolvedRows(
    table,
    props.tableLayout?.rowsPinnable
  );

  if (!resolvedRows.length) return <DataGridTableEmpty />;

  return (
    <>
      {resolvedRows.map(({ row, pinnedBoundary }) => (
        <DataGridTableRenderedRow
          key={row.id}
          row={row}
          pinnedBoundary={pinnedBoundary}
        />
      ))}
    </>
  );
};

/**
 * Memoized body rows: skip re-renders during active column resize.
 * Column widths update via CSS variables on the <table> element,
 * so the browser handles width changes without React re-renders.
 * A cell-selection drag gets the same treatment: the root re-renders once per
 * cell crossed, but painting goes through each cell's own Subscribe, so row
 * reconciliation during the drag is pure waste.
 */
const MemoizedDataGridTableBodyRows = memo(
  DataGridTableBodyRows,
  (_prev, next) =>
    !!next.table.state.columnResizing?.isResizingColumn ||
    next.table._isSelectingCells === true
) as typeof DataGridTableBodyRows;

const DataGridTableHeader = <TData extends object>() => {
  const { table, props } = useDataGrid<TData>();
  const mergedHeaderGroups = getDataGridTableMergedHeaderGroups(table);
  const hasRightPinnedColumns = hasDataGridTableRightPinnedColumns(table);

  return (
    <DataGridTableViewport>
      <DataGridTableBase>
        <DataGridTableHead>
          {mergedHeaderGroups.map((headerGroup, rowIndex) => {
            // The fill strip is one cell spanning every head row, so only
            // the first row renders it.
            const fillHeadCell =
              props.tableLayout?.columnsResizable && rowIndex === 0 ? (
                <DataGridTableFillHeadCell
                  rowSpan={mergedHeaderGroups.length}
                />
              ) : null;
            const renderHeadCell = (
              header: (typeof headerGroup.startHeaders)[number]
            ) => {
              const coveredHeaders = headerGroup.coveredHeaders.get(header.id);
              const resizeHeader = getDataGridHeadCellResizeHeader(
                header,
                coveredHeaders
              );

              return (
                <DataGridTableHeadRowCell
                  header={header}
                  coveredHeaders={coveredHeaders}
                  key={header.id}
                >
                  {renderDataGridTableHeadCellContent(header)}
                  {props.tableLayout?.columnsResizable &&
                    resizeHeader.column.getCanResize() && (
                      <DataGridTableHeadRowCellResize header={resizeHeader} />
                    )}
                </DataGridTableHeadRowCell>
              );
            };

            return (
              <DataGridTableHeadRow key={headerGroup.id} rowId={headerGroup.id}>
                {[
                  ...headerGroup.startHeaders,
                  ...headerGroup.centerHeaders,
                ].map(renderHeadCell)}
                {hasRightPinnedColumns ? fillHeadCell : null}
                {headerGroup.endHeaders.map(renderHeadCell)}
                {!hasRightPinnedColumns ? fillHeadCell : null}
              </DataGridTableHeadRow>
            );
          })}
        </DataGridTableHead>
      </DataGridTableBase>
    </DataGridTableViewport>
  );
};

const DataGridTable = <TData extends object>({
  footerContent,
  renderHeader = true,
}: {
  footerContent?: ReactNode;
  renderHeader?: boolean;
}) => {
  const { table, props } = useDataGrid<TData>();
  const mergedHeaderGroups = getDataGridTableMergedHeaderGroups(table);
  const hasRightPinnedColumns = hasDataGridTableRightPinnedColumns(table);

  return (
    <DataGridTableViewport>
      <DataGridTableBase>
        {renderHeader && (
          <DataGridTableHead>
            {mergedHeaderGroups.map((headerGroup, rowIndex) => {
              // The fill strip is one cell spanning every head row, so only
              // the first row renders it.
              const fillHeadCell =
                props.tableLayout?.columnsResizable && rowIndex === 0 ? (
                  <DataGridTableFillHeadCell
                    rowSpan={mergedHeaderGroups.length}
                  />
                ) : null;
              const renderHeadCell = (
                header: (typeof headerGroup.startHeaders)[number]
              ) => {
                const coveredHeaders = headerGroup.coveredHeaders.get(
                  header.id
                );
                const resizeHeader = getDataGridHeadCellResizeHeader(
                  header,
                  coveredHeaders
                );

                return (
                  <DataGridTableHeadRowCell
                    header={header}
                    coveredHeaders={coveredHeaders}
                    key={header.id}
                  >
                    {renderDataGridTableHeadCellContent(header)}
                    {props.tableLayout?.columnsResizable &&
                      resizeHeader.column.getCanResize() && (
                        <DataGridTableHeadRowCellResize header={resizeHeader} />
                      )}
                  </DataGridTableHeadRowCell>
                );
              };

              return (
                <DataGridTableHeadRow
                  key={headerGroup.id}
                  rowId={headerGroup.id}
                >
                  {[
                    ...headerGroup.startHeaders,
                    ...headerGroup.centerHeaders,
                  ].map(renderHeadCell)}
                  {hasRightPinnedColumns ? fillHeadCell : null}
                  {headerGroup.endHeaders.map(renderHeadCell)}
                  {!hasRightPinnedColumns ? fillHeadCell : null}
                </DataGridTableHeadRow>
              );
            })}
          </DataGridTableHead>
        )}

        {renderHeader &&
          (props.tableLayout?.stripped || !props.tableLayout?.rowBorder) && (
            <DataGridTableRowSpacer />
          )}

        <DataGridTableBody>
          <MemoizedDataGridTableBodyRows table={table} />
          {props.appendRow}
          <DataGridTableAddRow />
        </DataGridTableBody>

        {footerContent && (
          <DataGridTableFoot>{footerContent}</DataGridTableFoot>
        )}
      </DataGridTableBase>
    </DataGridTableViewport>
  );
};

export {
  DataGridTable,
  DataGridTableAddRow,
  DataGridTableBase,
  DataGridTableBody,
  DataGridTableBodyRow,
  DataGridTableBodyRowCell,
  DataGridTableBodyRowExpandded,
  DataGridTableRenderedRow,
  DataGridTableBodyRowSkeleton,
  DataGridTableBodyRowSkeletonCell,
  DataGridTableEmpty,
  DataGridTableFillBodyCell,
  DataGridTableFillHeadCell,
  DataGridTableFoot,
  DataGridTableFootRow,
  DataGridTableFootRowCell,
  DataGridTableHeader,
  DataGridTableHead,
  DataGridTableHeadRow,
  DataGridTableHeadRowCell,
  DataGridTableHeadRowCellResize,
  DataGridTableLoader,
  DataGridTableRowExpand,
  DataGridTableRowPin,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
  DataGridTableRowSpacer,
  DataGridTableViewport,
};
