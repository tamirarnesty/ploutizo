'use no memo';

import { memo, useLayoutEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowLeftToLineIcon,
  ArrowRightIcon,
  ArrowRightToLineIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  PinOffIcon,
  Settings2Icon,
} from 'lucide-react';
import { Subscribe } from '@tanstack/react-table';
import type { HTMLAttributes, ReactNode } from 'react';
import type { Column } from '@tanstack/react-table';
import type {
  DataGridContextProps,
  DataGridLayoutProps,
  DataGridTableInstance,
} from '@/components/reui/data-grid/data-grid';
import type { DataGridFeatures } from '@/components/reui/data-grid/data-grid-features';
import { useDataGrid } from '@/components/reui/data-grid/data-grid';
import {
  getColumnHeaderLabel,
  getDataGridHeaderSpans,
} from '@/components/reui/data-grid/data-grid-cells';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/dropdown-menu';
import { Button } from '@/components/button';

interface DataGridColumnHeaderProps<
  TData extends object,
  TValue,
> extends HTMLAttributes<HTMLDivElement> {
  column: Column<DataGridFeatures, TData, TValue>;
  /** When omitted, uses `column.columnDef.meta.headerTitle`, then a string `columnDef.header`, then `column.id`. */
  title?: string;
  icon?: ReactNode;
  /** Reserved; pin controls are gated by tableLayout.columnsPinnable + column.getCanPin(). */
  pinnable?: boolean;
  filter?: ReactNode;
  visibility?: boolean;
}

// Unpinning moves a column into another header list (pinned, windowed center),
// which remounts its header, so the focus request outlives the button: the next
// header rendered for that column takes it. `column` is a stable reference.
const pendingUnpinFocus = new WeakSet<object>();

type DataGridColumnPin = ReturnType<
  Column<DataGridFeatures, object, unknown>['getIsPinned']
>;

const getDataGridColumnMovePlan = <TData extends object, TValue>(
  column: Column<DataGridFeatures, TData, TValue>,
  table: DataGridTableInstance<TData>,
  isPinned: DataGridColumnPin
) => {
  // The order a move rewrites: the consumer's columnOrder (TanStack defaults it
  // to []), then every leaf it leaves out, in definition order - the same
  // completion TanStack applies when rendering, so a rendered neighbour is
  // always present to re-seat beside, even after columns are added later.
  const columnOrderState = table.state.columnOrder;
  const columnOrderIds = new Set(columnOrderState);
  const definitionOrder = table
    .getAllColumns()
    .flatMap((topColumn) => topColumn.getLeafColumns())
    .map((leafColumn) => leafColumn.id);
  const columnOrder = [
    ...columnOrderState,
    ...definitionOrder.filter((id) => !columnOrderIds.has(id)),
  ];

  // Move neighbours come from what is RENDERED: the column's own pin bucket,
  // visible columns only. Stepping through the raw columnOrder would trade
  // places with a hidden or pinned column - an enabled click that moves nothing.
  // With grouping in TanStack's default "reorder" mode, grouped columns render
  // first whatever columnOrder says: they neither move nor serve as a target.
  const groupedColumnMode = (
    table.options as { groupedColumnMode?: false | 'reorder' | 'remove' }
  ).groupedColumnMode;
  const isHoistedByGrouping = (target: object) =>
    groupedColumnMode !== false &&
    typeof (target as { getIsGrouped?: unknown }).getIsGrouped === 'function' &&
    (target as { getIsGrouped: () => boolean }).getIsGrouped();
  const renderedLeaves = (
    isPinned === 'start'
      ? table.getStartVisibleLeafColumns()
      : isPinned === 'end'
        ? table.getEndVisibleLeafColumns()
        : table.getCenterVisibleLeafColumns()
  )
    .filter((leafColumn) => !isHoistedByGrouping(leafColumn))
    .map((leafColumn) => leafColumn.id);
  const renderedOrder = new Map(renderedLeaves.map((id, index) => [id, index]));
  const byRenderedOrder = (a: string, b: string) =>
    renderedOrder.get(a)! - renderedOrder.get(b)!;
  // A peer is a sibling at this column's header level with its rendered
  // leaves, so a group or a meta.headerColSpan span moves as one.
  const headerSpans = getDataGridHeaderSpans(table);
  const coveredIds = new Set(
    [...headerSpans.values()].flat().map((leafColumn) => leafColumn.id)
  );
  // Siblings only: a leaf stepping out of its group would split its header.
  const renderedPeers = (column.parent?.columns ?? table.getAllColumns())
    .filter((sibling) => !coveredIds.has(sibling.id))
    .map((sibling) =>
      [...sibling.getLeafColumns(), ...(headerSpans.get(sibling.id) ?? [])]
        .map((leafColumn) => leafColumn.id)
        .filter((id) => renderedOrder.has(id))
        .sort(byRenderedOrder)
    )
    .filter((leaves) => leaves.length > 0)
    .sort((a, b) => byRenderedOrder(a[0], b[0]));
  const renderedIndex = column.columns.length
    ? -1
    : renderedPeers.findIndex((leaves) => leaves[0] === column.id);
  const leftNeighbour =
    renderedIndex > 0 ? renderedPeers[renderedIndex - 1] : undefined;
  const rightNeighbour =
    renderedIndex !== -1 && renderedIndex < renderedPeers.length - 1
      ? renderedPeers[renderedIndex + 1]
      : undefined;

  /** Re-seats this column, with the leaves its header spans, beside a rendered
   * neighbour; every other column, hidden or pinned, keeps its place. */
  const moveBeside = (neighbour: string[], side: 'before' | 'after') => {
    const moving = renderedPeers[renderedIndex] ?? [column.id];
    const movingIds = new Set(moving);
    const newOrder = columnOrder.filter((id) => !movingIds.has(id));
    const anchor =
      side === 'before' ? neighbour[0] : neighbour[neighbour.length - 1];
    const at = anchor === undefined ? -1 : newOrder.indexOf(anchor);
    if (at === -1) return;
    newOrder.splice(side === 'before' ? at : at + 1, 0, ...moving);
    table.setColumnOrder(newOrder);
  };

  return { leftNeighbour, rightNeighbour, moveBeside };
};

const hasDataGridColumnHeaderMenu = <TData extends object>(
  tableLayout: DataGridLayoutProps<TData>['tableLayout'],
  visibility: boolean,
  canPin: boolean
) =>
  tableLayout?.columnsMovable ||
  (tableLayout?.columnsVisibility && visibility) ||
  (tableLayout?.columnsPinnable && canPin);

// Built on each render: its neighbours are new arrays every time, so no memo of
// it ever held.
const buildDataGridColumnHeaderMenuItems = <TData extends object, TValue>({
  column,
  table,
  tableLayout,
  i18n,
  filter,
  visibility,
}: {
  column: Column<DataGridFeatures, TData, TValue>;
  table: DataGridTableInstance<TData>;
  tableLayout: DataGridLayoutProps<TData>['tableLayout'];
  i18n: DataGridContextProps<TData>['i18n'];
  filter: ReactNode;
  visibility: boolean;
}) => {
  const canSort = column.getCanSort();
  const isSorted = column.getIsSorted();
  const canPin = column.getCanPin();
  const isPinned = column.getIsPinned();
  const { leftNeighbour, rightNeighbour, moveBeside } =
    getDataGridColumnMovePlan(column, table, isPinned);
  const items: ReactNode[] = [];
  let hasPreviousSection = false;

  // Filter section
  if (filter) {
    items.push(
      <DropdownMenuGroup key="group-filter">
        <DropdownMenuLabel key="filter">{filter}</DropdownMenuLabel>
      </DropdownMenuGroup>
    );
    hasPreviousSection = true;
  }

  // Sort section
  if (canSort) {
    if (hasPreviousSection) {
      items.push(<DropdownMenuSeparator key="sep-sort" />);
    }
    items.push(
      <DropdownMenuItem
        key="sort-asc"
        onClick={() => {
          if (isSorted === 'asc') {
            column.clearSorting();
          } else {
            column.toggleSorting(false);
          }
        }}
        disabled={!canSort}
      >
        <ArrowUpIcon className="size-3.5!" />
        <span className="grow">{i18n.labels.sortAscending}</span>
        {isSorted === 'asc' && (
          <CheckIcon className="size-4 text-primary opacity-100!" />
        )}
      </DropdownMenuItem>,
      <DropdownMenuItem
        key="sort-desc"
        onClick={() => {
          if (isSorted === 'desc') {
            column.clearSorting();
          } else {
            column.toggleSorting(true);
          }
        }}
        disabled={!canSort}
      >
        <ArrowDownIcon className="size-3.5!" />
        <span className="grow">{i18n.labels.sortDescending}</span>
        {isSorted === 'desc' && (
          <CheckIcon className="size-4 text-primary opacity-100!" />
        )}
      </DropdownMenuItem>
    );
    hasPreviousSection = true;
  }

  // Pin section
  if (tableLayout?.columnsPinnable && canPin) {
    if (hasPreviousSection) {
      items.push(<DropdownMenuSeparator key="sep-pin" />);
    }
    items.push(
      <DropdownMenuItem
        key="pin-left"
        onClick={() => column.pin(isPinned === 'start' ? false : 'start')}
      >
        <ArrowLeftToLineIcon className="size-3.5!" aria-hidden="true" />
        <span className="grow">{i18n.labels.pinColumnStart}</span>
        {isPinned === 'start' && (
          <CheckIcon className="size-4 text-primary opacity-100!" />
        )}
      </DropdownMenuItem>,
      <DropdownMenuItem
        key="pin-right"
        onClick={() => column.pin(isPinned === 'end' ? false : 'end')}
      >
        <ArrowRightToLineIcon className="size-3.5!" aria-hidden="true" />
        <span className="grow">{i18n.labels.pinColumnEnd}</span>
        {isPinned === 'end' && (
          <CheckIcon className="size-4 text-primary opacity-100!" />
        )}
      </DropdownMenuItem>
    );
    hasPreviousSection = true;
  }

  // Move section
  if (tableLayout?.columnsMovable) {
    if (hasPreviousSection) {
      items.push(<DropdownMenuSeparator key="sep-move" />);
    }
    items.push(
      <DropdownMenuItem
        key="move-left"
        onClick={() => {
          if (leftNeighbour) moveBeside(leftNeighbour, 'before');
        }}
        disabled={!leftNeighbour || isPinned !== false}
      >
        <ArrowLeftIcon className="size-3.5!" aria-hidden="true" />
        <span>{i18n.labels.moveColumnStart}</span>
      </DropdownMenuItem>,
      <DropdownMenuItem
        key="move-right"
        onClick={() => {
          if (rightNeighbour) moveBeside(rightNeighbour, 'after');
        }}
        disabled={!rightNeighbour || isPinned !== false}
      >
        <ArrowRightIcon className="size-3.5!" aria-hidden="true" />
        <span>{i18n.labels.moveColumnEnd}</span>
      </DropdownMenuItem>
    );
    hasPreviousSection = true;
  }

  // Visibility section
  if (tableLayout?.columnsVisibility && visibility) {
    if (hasPreviousSection) {
      items.push(<DropdownMenuSeparator key="sep-visibility" />);
    }
    items.push(
      <DropdownMenuSub key="visibility">
        <DropdownMenuSubTrigger>
          <Settings2Icon className="size-3.5!" />
          <span>{i18n.labels.columnsMenu}</span>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent side="right">
          {table
            .getAllColumns()
            .filter((col) => col.getCanHide())
            .map((col) => (
              <DropdownMenuCheckboxItem
                key={col.id}
                checked={col.getIsVisible()}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(value) => col.toggleVisibility(!!value)}
                className={
                  getColumnHeaderLabel(col) === col.id
                    ? 'capitalize'
                    : undefined
                }
              >
                {getColumnHeaderLabel(col)}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  }

  return items;
};

const getDataGridColumnHeaderButtonLook = <TData extends object, TValue>({
  column,
  table,
  tableLayout,
  className,
}: {
  column: Column<DataGridFeatures, TData, TValue>;
  table: DataGridTableInstance<TData>;
  tableLayout: DataGridLayoutProps<TData>['tableLayout'];
  className?: string;
}) => {
  const isPinned = column.getIsPinned();
  // The column that renders last already clears its resize handle with pe-8;
  // an end-pinned one has the handle at its start.
  const isResizable = tableLayout?.columnsResizable && column.getCanResize();
  const rendersLast =
    isPinned !== 'end' &&
    column.getIsLastColumn(isPinned || 'center') &&
    (!isPinned || table.getCenterVisibleLeafColumns().length === 0) &&
    table.getEndVisibleLeafColumns().length === 0;

  // Any other start-pinned column's handle covers the last 20px of its cell,
  // so the unpin button steps in until it clears the handle in both densities.
  // The step is padding on a wrapper that shrinks first: a column too narrow
  // for label, button and clearance gives the clearance back, never the label.
  const unpinClearsResizeHandle =
    isResizable && isPinned === 'start' && !rendersLast;

  // The open look keys on `aria-expanded`, which every base's menu trigger
  // sets while its menu shows. `data-[state=open]` is Radix's alone: Base UI
  // writes `data-popup-open` and UI SDK `data-open`.
  // While the grid loads the button is `aria-disabled`, never `disabled`: that
  // one takes the focus off the header whose press started the load.
  const headerButtonClassName = cn(
    'h-6 rounded-lg px-2 font-normal text-secondary-foreground/80 hover:bg-secondary hover:text-foreground aria-expanded:bg-secondary aria-expanded:text-foreground',
    // a dense header has no room for a ring around its buttons
    tableLayout?.dense && 'focus-visible:ring-inset',
    'aria-disabled:pointer-events-none aria-disabled:opacity-50',
    // A label wider than its column ends in an ellipsis, as the cells below it
    // do: it ran over the next header, where a press on its sort icon reached
    // the resize handle or that column's button. It stays whole as long as the
    // icon ends inside the cell: the button takes the cell's end padding, and
    // only its own empty 8px may pass the edge. With a resize handle there, or
    // an unpin button after it, it stops at the edge, and 6px short of that
    // where the handle lies inside the cell, which keeps the icon clear of it.
    tableLayout?.dense
      ? 'max-w-[calc(--spacing(4)+100%)]'
      : 'max-w-[calc(--spacing(5)+100%)]',
    (isResizable || isPinned) &&
      (tableLayout?.dense
        ? 'max-w-[calc(--spacing(2)+100%)]'
        : 'max-w-[calc(--spacing(3)+100%)]'),
    unpinClearsResizeHandle &&
      (tableLayout?.dense
        ? 'max-w-[calc(--spacing(0.5)+100%)]'
        : 'max-w-[calc(--spacing(1.5)+100%)]'),
    isResizable && rendersLast && 'max-w-[calc(--spacing(6.5)+100%)]',
    className
  );

  return { headerButtonClassName, unpinClearsResizeHandle };
};

const renderDataGridColumnHeaderSortIcon = (
  canSort: boolean,
  isSorted: false | 'asc' | 'desc'
) =>
  canSort &&
  (isSorted === 'desc' ? (
    <ArrowDownIcon className="size-3.25" aria-hidden="true" />
  ) : isSorted === 'asc' ? (
    <ArrowUpIcon className="size-3.25" aria-hidden="true" />
  ) : (
    <ChevronsUpDownIcon className="mt-px size-3.25" aria-hidden="true" />
  ));

const renderDataGridColumnHeaderUnpin = <TData extends object, TValue>({
  column,
  tableLayout,
  unpinLabel,
  unpinClearsResizeHandle,
}: {
  column: Column<DataGridFeatures, TData, TValue>;
  tableLayout: DataGridLayoutProps<TData>['tableLayout'];
  unpinLabel: string;
  unpinClearsResizeHandle: boolean | undefined;
}) => (
  <span
    className={cn(
      '-me-1 flex min-w-7 shrink-[999]',
      unpinClearsResizeHandle && 'pe-4'
    )}
  >
    <Button
      size="icon-sm"
      variant="ghost"
      className={cn(
        'size-7 rounded-lg',
        tableLayout?.dense && 'focus-visible:ring-inset'
      )}
      onClick={(event) => {
        const scrollArea = event.currentTarget.closest<HTMLElement>(
          '[data-slot="scroll-area-viewport"]'
        );
        pendingUnpinFocus.add(column);
        column.pin(false);
        // A column the virtual window leaves unmounted claims nothing,
        // so the grid's scroll area takes focus instead of the page.
        requestAnimationFrame(() => {
          if (pendingUnpinFocus.delete(column)) scrollArea?.focus();
        });
      }}
      aria-label={unpinLabel}
      title={unpinLabel}
    >
      <PinOffIcon className="size-3.5! opacity-50!" aria-hidden="true" />
    </Button>
  </span>
);

const DataGridColumnHeaderInner = <TData extends object, TValue>({
  column,
  title,
  icon,
  className,
  filter,
  visibility = false,
}: DataGridColumnHeaderProps<TData, TValue>) => {
  const { i18n, isLoading, table, props } = useDataGrid<TData>();
  const resolvedTitle = title ?? getColumnHeaderLabel(column);

  const isSorted = column.getIsSorted();
  const isPinned = column.getIsPinned();
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (pendingUnpinFocus.delete(column)) menuTriggerRef.current?.focus();
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const canSort = column.getCanSort();
  const canPin = column.getCanPin();
  const canResize = column.getCanResize();

  // column.toggleSorting has no getCanSort() guard of its own, and the
  // direct button also renders for columns that are only resizable.
  const handleSort = () => {
    if (!canSort || isLoading) return;
    if (isSorted === 'asc') {
      column.toggleSorting(true);
    } else if (isSorted === 'desc') {
      column.clearSorting();
    } else {
      column.toggleSorting(false);
    }
  };

  const headerLabelClassName = cn(
    'inline-flex h-full items-center gap-1.5 text-[0.8125rem] leading-[calc(1.125/0.8125)] font-normal text-secondary-foreground/80 [&_svg]:size-3.5 [&_svg]:opacity-60',
    className
  );

  const { headerButtonClassName, unpinClearsResizeHandle } =
    getDataGridColumnHeaderButtonLook({
      column,
      table,
      tableLayout: props.tableLayout,
      className,
    });
  const sortIcon = renderDataGridColumnHeaderSortIcon(canSort, isSorted);
  const hasControls =
    hasDataGridColumnHeaderMenu(props.tableLayout, visibility, canPin) ||
    filter;

  if (hasControls) {
    const menuItems = buildDataGridColumnHeaderMenuItems({
      column,
      table,
      tableLayout: props.tableLayout,
      i18n,
      filter,
      visibility,
    });

    return (
      <div className="-ms-2 flex h-full items-center justify-between gap-1.5">
        <DropdownMenu
          open={menuOpen}
          onOpenChange={(open) => setMenuOpen(open && !isLoading)}
        >
          <DropdownMenuTrigger
            ref={menuTriggerRef}
            render={
              <Button
                variant="ghost"
                className={headerButtonClassName}
                aria-disabled={isLoading || undefined}
              >
                {icon && icon}
                <span className="truncate">{resolvedTitle}</span>
                {sortIcon}
              </Button>
            }
          />
          <DropdownMenuContent className="w-40" align="start">
            {menuItems}
          </DropdownMenuContent>
        </DropdownMenu>
        {props.tableLayout?.columnsPinnable &&
          canPin &&
          isPinned &&
          renderDataGridColumnHeaderUnpin({
            column,
            tableLayout: props.tableLayout,
            unpinLabel: i18n.labels.unpinColumn(resolvedTitle),
            unpinClearsResizeHandle,
          })}
      </div>
    );
  }

  if (canSort || (props.tableLayout?.columnsResizable && canResize)) {
    return (
      <div className="-ms-2 flex h-full items-center">
        <Button
          variant="ghost"
          className={headerButtonClassName}
          aria-disabled={isLoading || undefined}
          onClick={handleSort}
        >
          {icon && icon}
          <span className="truncate">{resolvedTitle}</span>
          {sortIcon}
        </Button>
      </div>
    );
  }

  return (
    <div className={headerLabelClassName}>
      {icon && icon}
      {resolvedTitle}
    </div>
  );
};

const DataGridColumnHeaderMemo = memo(DataGridColumnHeaderInner) as <
  TData extends object,
  TValue,
>(
  props: DataGridColumnHeaderProps<TData, TValue> & {
    /** Internal: the state slices the header re-renders on. Not part of the public API. */
    subscribedState?: unknown;
  }
) => ReactNode;

/**
 * Sort and pin state reaches this header through builder calls on `column`
 * (`getIsSorted()`, `getIsPinned()`), and `column` keeps its identity across
 * renders, so anything memoized against it (the `memo` below, or a consumer's
 * compiled header template) never re-runs those reads: frozen sort arrows and
 * pin controls. The `Subscribe` below turns the slices this header actually
 * reads into a real reactive dependency, and threading the selection through
 * as a prop is what lets it past the `memo`.
 */
const DataGridColumnHeader = <TData extends object, TValue>(
  props: DataGridColumnHeaderProps<TData, TValue>
) => {
  const { table } = useDataGrid();

  return (
    <Subscribe
      source={table.store}
      selector={(state) => ({
        sorting: state.sorting,
        columnPinning: state.columnPinning,
        columnOrder: state.columnOrder,
        columnVisibility: state.columnVisibility,
      })}
    >
      {(subscribed) => (
        <DataGridColumnHeaderMemo {...props} subscribedState={subscribed} />
      )}
    </Subscribe>
  );
};

export { DataGridColumnHeader };
export type { DataGridColumnHeaderProps };
