'use client';

// Opted out of React Compiler with the rest of the grid (see data-grid.tsx).
'use no memo';

import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import type { FocusEvent, JSX, ReactNode } from 'react';
import { useDataGrid } from '@/components/reui/data-grid/data-grid';
import { Skeleton } from '@/components/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/select';
import { Button } from '@/components/button';

interface DataGridPaginationProps {
  sizes?: number[];
  sizesInfo?: string;
  sizesLabel?: string;
  sizesDescription?: string;
  sizesSkeleton?: ReactNode;
  more?: boolean;
  /** Page buttons the truncated middle shows; the row adds first, last and
   *  an ellipsis for each hidden stretch. Clamped to a minimum of 3. */
  moreLimit?: number;
  info?: string;
  infoSkeleton?: ReactNode;
  className?: string;
  rowsPerPageLabel?: string;
  previousPageLabel?: string;
  nextPageLabel?: string;
  ellipsisText?: string;
}

/**
 * One slot in the page row: a page button, or an ellipsis that jumps over the
 * pages it stands for.
 */
type DataGridPaginationItem =
  | { type: 'page'; index: number }
  | { type: 'ellipsis'; direction: 'previous'; target: number }
  | { type: 'ellipsis'; direction: 'next'; target: number };

/**
 * The adaptive window: first page, the run around the current one, last page,
 * with an ellipsis standing in for each hidden stretch. It replaced fixed
 * BLOCKS (1-5, then 6-10) because a block never shows the last page, so on a
 * 50-page grid there was no way to reach the end - the primitive wires only
 * `previousPage()` / `nextPage()`, so there is no last-page arrow either.
 *
 * `limit` is `moreLimit`: how many page buttons the truncated middle shows.
 * At the default of 5 this emits exactly the same rows as the block version
 * did at `moreLimit: 5`, so the prop keeps both its meaning and its default.
 * An ellipsis never stands for a single page, because the early return covers
 * every count a full row could hold.
 */
const getDataGridPaginationItems = (
  pageIndex: number,
  pageCount: number,
  limit: number
): DataGridPaginationItem[] => {
  // Pages flanking the current one, per side. The run is rebuilt from it so
  // the count is always odd: an even `limit` would make the head and tail
  // rows one slot wider than the middle, and the footer would twitch as the
  // user pages through.
  const sibling = Math.max(0, Math.floor(((Math.floor(limit) || 3) - 3) / 2));
  const pages = sibling * 2 + 3;

  // Two ellipses cost the width of two pages, so below this there is nothing
  // to gain by hiding any.
  if (pageCount <= pages + 2) {
    return Array.from({ length: pageCount }, (_, index) => ({
      type: 'page' as const,
      index,
    }));
  }

  if (pageIndex <= sibling + 2) {
    return [
      ...Array.from({ length: pages }, (_, index) => ({
        type: 'page' as const,
        index,
      })),
      { type: 'ellipsis', direction: 'next', target: pages },
      { type: 'page', index: pageCount - 1 },
    ];
  }

  if (pageIndex >= pageCount - sibling - 3) {
    return [
      { type: 'page', index: 0 },
      {
        type: 'ellipsis',
        direction: 'previous',
        target: pageCount - pages - 1,
      },
      ...Array.from({ length: pages }, (_, offset) => ({
        type: 'page' as const,
        index: pageCount - pages + offset,
      })),
    ];
  }

  return [
    { type: 'page', index: 0 },
    {
      type: 'ellipsis',
      direction: 'previous',
      target: pageIndex - sibling - 1,
    },
    ...Array.from({ length: sibling * 2 + 1 }, (_, offset) => ({
      type: 'page' as const,
      index: pageIndex - sibling + offset,
    })),
    { type: 'ellipsis', direction: 'next', target: pageIndex + sibling + 1 },
    { type: 'page', index: pageCount - 1 },
  ];
};

/**
 * A page button is square at one digit and grows from there, so the row does
 * not reflow when the count crosses 10 or 100. The floor is each style's own
 * `icon-sm` square, which is also its `sm` HEIGHT, so the numbers stay square
 * and keep the arrows' height. Hardcoding one value would be right in three
 * styles and wrong in five.
 */
const PAGE_BUTTON_WIDTH_CLASS = 'min-w-7';

/**
 * While a load runs a control is `aria-disabled` and ignores its press, never
 * `disabled`: that one takes the focus off the control that started the load.
 */
const INACTIVE_CLASS =
  'aria-disabled:pointer-events-none aria-disabled:opacity-50';

const useDataGridPaginationCounts = () => {
  const { table, recordCount: currentCount, isLoading } = useDataGrid();
  const pageSize = table.state.pagination.pageSize;

  // What the last finished load counted: null through the first one, which has
  // nothing to page through and shows the skeletons. A later load keeps the
  // controls, on these counts when the app has none until its rows arrive.
  const tablePageCount = table.getPageCount();
  const [loaded, setLoaded] = useState<{
    recordCount: number;
    pageCount: number;
  } | null>(null);
  if (
    !isLoading &&
    !(
      Object.is(loaded?.recordCount, currentCount) &&
      Object.is(loaded?.pageCount, tablePageCount)
    )
  ) {
    setLoaded({ recordCount: currentCount, pageCount: tablePageCount });
  }
  const isFirstLoad = isLoading && !loaded;
  const recordCount = currentCount || (isLoading && loaded?.recordCount) || 0;

  const pageCount =
    isLoading && tablePageCount < 1 && loaded && loaded.pageCount > 0
      ? Math.ceil(recordCount / pageSize)
      : tablePageCount;

  return { isFirstLoad, recordCount, pageCount };
};

const DataGridPagination = (props: DataGridPaginationProps): JSX.Element => {
  const { i18n, table, isLoading } = useDataGrid();
  const { isFirstLoad, recordCount, pageCount } = useDataGridPaginationCounts();

  const [sizesOpen, setSizesOpen] = useState(false);
  const [focusedArrow, setFocusedArrow] = useState<'previous' | 'next' | null>(
    null
  );

  // An ellipsis goes away once it hides no page. When it had the focus, the
  // current page's button takes it.
  const pagesRef = useRef<HTMLDivElement>(null);
  const focusedRef = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (!focusedRef.current || focusedRef.current.isConnected) return;
    focusedRef.current = null;
    pagesRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.focus();
  });

  // Ploutizo: ReUI spreads props over its defaults, which lint rejects.
  const mergedProps: DataGridPaginationProps = {
    ...props,
    sizes: props.sizes ?? [5, 10, 25, 50, 100],
    sizesSkeleton: props.sizesSkeleton ?? <Skeleton className="h-8 w-44" />,
    infoSkeleton: props.infoSkeleton ?? <Skeleton className="h-8 w-60" />,
    rowsPerPageLabel: props.rowsPerPageLabel ?? i18n.labels.rowsPerPage,
    previousPageLabel: props.previousPageLabel ?? i18n.labels.previousPage,
    nextPageLabel: props.nextPageLabel ?? i18n.labels.nextPage,
    ellipsisText: props.ellipsisText ?? i18n.labels.paginationEllipsis,
  };

  const btnBaseClasses = cn('p-0 text-sm', INACTIVE_CLASS);
  const btnArrowClasses = cn(btnBaseClasses, 'rtl:rotate-180 rtl:transform');
  const pageIndex = table.state.pagination.pageIndex;
  const pageSize = table.state.pagination.pageSize;
  const from = recordCount === 0 ? 0 : pageIndex * pageSize + 1;
  const to = Math.min((pageIndex + 1) * pageSize, recordCount);
  // A supplied `info` keeps its placeholder-template contract; the default
  // routes through the i18n label function, where word order is free.
  const paginationInfo = mergedProps.info
    ? mergedProps.info
        .replaceAll('{from}', from.toString())
        .replaceAll('{to}', to.toString())
        .replaceAll('{count}', recordCount.toString())
    : i18n.labels.paginationInfo({ from, to, count: recordCount });

  const paginationItems = getDataGridPaginationItems(
    pageIndex,
    pageCount,
    mergedProps.moreLimit ?? 5
  );

  const goToPage = (index: number) => {
    if (!isLoading && index !== pageIndex) table.setPageIndex(index);
  };

  // At its end of the pages an arrow is `disabled`, but not while it has the
  // focus: a press that reaches the first or the last page keeps its place.
  const getArrowProps = (arrow: 'previous' | 'next') => {
    const canPress =
      arrow === 'previous'
        ? table.getCanPreviousPage()
        : isLoading
          ? pageIndex < pageCount - 1
          : table.getCanNextPage();
    return {
      disabled: !canPress && focusedArrow !== arrow,
      'aria-disabled': isLoading || !canPress || undefined,
      onFocus: () => setFocusedArrow(arrow),
      // Nothing takes the focus when the window loses it: the arrow gets it back.
      onBlur: (event: FocusEvent) => {
        if (event.relatedTarget) setFocusedArrow(null);
      },
      onClick: () => {
        if (isLoading || !canPress) return;
        if (arrow === 'previous') table.previousPage();
        else table.nextPage();
      },
    };
  };

  return (
    <div
      data-slot="data-grid-pagination"
      className={cn(
        'flex grow flex-col flex-wrap items-center justify-between gap-2.5 py-2.5 sm:flex-row sm:py-0',
        mergedProps.className
      )}
    >
      <div className="order-2 flex flex-wrap items-center gap-x-2.5 pb-2.5 sm:order-1 sm:pb-0">
        {isFirstLoad ? (
          mergedProps.sizesSkeleton
        ) : (
          <>
            <div className="text-sm text-muted-foreground">
              {mergedProps.rowsPerPageLabel}
            </div>
            <Select
              value={`${pageSize}`}
              open={sizesOpen}
              onOpenChange={(open) => setSizesOpen(open && !isLoading)}
              onValueChange={(value) => {
                // Typing on the closed trigger picks a size too.
                if (isLoading) return;
                const newPageSize = Number(value);
                table.setPageSize(newPageSize);
              }}
            >
              {/* w-fit with a min, never a fixed width: a fixed w-16 clipped
                  the value "100" by 1px at nova's paddings, while fit-content
                  grows the trigger for 3-digit sizes and the min keeps the
                  1-2 digit ones from collapsing narrower than 64px. */}
              <SelectTrigger
                aria-label={mergedProps.rowsPerPageLabel}
                aria-disabled={isLoading || undefined}
                className={cn('w-fit min-w-16', INACTIVE_CLASS)}
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                align="start"
                alignItemWithTrigger={false}
                className="min-w-(--anchor-width)"
              >
                {mergedProps.sizes?.map((size: number) => (
                  <SelectItem key={size} value={`${size}`}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </div>
      <div className="order-1 flex flex-col items-center justify-center gap-2.5 pt-2.5 sm:order-2 sm:flex-row sm:justify-end sm:pt-0">
        {isFirstLoad ? (
          mergedProps.infoSkeleton
        ) : (
          <>
            <div className="order-2 text-sm text-nowrap text-muted-foreground sm:order-1">
              {paginationInfo}
            </div>
            {pageCount > 1 && (
              <div
                ref={pagesRef}
                className="order-1 flex flex-wrap items-center justify-center gap-1 sm:flex-nowrap"
                onFocus={(event) => {
                  focusedRef.current = event.target;
                }}
                onBlur={() => {
                  focusedRef.current = null;
                }}
              >
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className={btnArrowClasses}
                  {...getArrowProps('previous')}
                >
                  <span className="sr-only">
                    {mergedProps.previousPageLabel}
                  </span>
                  <ChevronLeftIcon className="size-4" />
                </Button>

                {paginationItems.map((item) =>
                  item.type === 'page' ? (
                    <Button
                      key={`page-${item.index}`}
                      size="sm"
                      variant="ghost"
                      aria-label={i18n.labels.goToPage(item.index + 1)}
                      aria-current={
                        pageIndex === item.index ? 'page' : undefined
                      }
                      aria-disabled={isLoading || undefined}
                      className={cn(
                        PAGE_BUTTON_WIDTH_CLASS,
                        INACTIVE_CLASS,
                        'px-1.5 text-sm',
                        'text-muted-foreground',
                        {
                          'bg-accent text-accent-foreground':
                            pageIndex === item.index,
                        }
                      )}
                      onClick={() => goToPage(item.index)}
                    >
                      {item.index + 1}
                    </Button>
                  ) : (
                    /* Clickable, unlike the shadcn PaginationEllipsis, which is
                       an aria-hidden span. This one MOVES the user, so it needs
                       a name saying where. */
                    <Button
                      key={`ellipsis-${item.direction}`}
                      size="icon-sm"
                      className={btnBaseClasses}
                      variant="ghost"
                      aria-label={i18n.labels.goToPage(item.target + 1)}
                      aria-disabled={isLoading || undefined}
                      onClick={() => goToPage(item.target)}
                    >
                      {mergedProps.ellipsisText}
                    </Button>
                  )
                )}

                <Button
                  size="icon-sm"
                  variant="ghost"
                  className={btnArrowClasses}
                  {...getArrowProps('next')}
                >
                  <span className="sr-only">{mergedProps.nextPageLabel}</span>
                  <ChevronRightIcon className="size-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export { DataGridPagination };
export type { DataGridPaginationProps };
