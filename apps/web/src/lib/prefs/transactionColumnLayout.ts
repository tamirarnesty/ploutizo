/**
 * Browser preference for the transactions table: column sequence and widths,
 * each in a cookie. A missing or unreadable value is the product default.
 */

import type { ColumnPinningState } from '@tanstack/react-table';

export const TRANSACTION_COLUMN_ORDER_COOKIE = 'transaction_column_order';
export const TRANSACTION_COLUMN_WIDTHS_COOKIE = 'transaction_column_widths';

export const TRANSACTION_COLUMN_IDS = [
  'date',
  'type',
  'description',
  'category',
  'account',
  'assignees',
  'tags',
  'amount',
  'actions',
] as const;

export type TransactionColumnId = (typeof TRANSACTION_COLUMN_IDS)[number];

export const TRANSACTION_ACTIONS_COLUMN_ID: TransactionColumnId = 'actions';

/** Actions is pinned to the trailing edge, so Amount is last when it ends the unpinned columns. */
export const TRANSACTION_COLUMN_PINNING: ColumnPinningState = {
  start: [],
  end: [TRANSACTION_ACTIONS_COLUMN_ID],
};

/** Pixel sizes from the column definitions. Absent sizing state uses these. */
export const TRANSACTION_COLUMN_SIZES: Record<TransactionColumnId, number> = {
  date: 130,
  type: 140,
  description: 200,
  category: 160,
  account: 220,
  assignees: 150,
  tags: 160,
  amount: 144,
  actions: 48,
};

const MIN_COLUMN_WIDTH = 20;

const sameSequence = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((id, index) => id === right[index]);

// `~` and `:` need no cookie encoding and appear in no column id or width.
export const serializeTransactionColumnOrder = (order: readonly string[]) =>
  order.join('~');

export const parseTransactionColumnOrder = (value: string | undefined) =>
  value ? value.split('~') : null;

export const serializeTransactionColumnWidths = (
  widths: Record<string, number>
) =>
  Object.entries(widths)
    .map(([id, width]) => `${id}:${width}`)
    .join('~');

export const parseTransactionColumnWidths = (
  value: string | undefined
): Record<string, number> => {
  const widths: Record<string, number> = {};
  for (const entry of value?.split('~') ?? []) {
    const [id, size] = entry.split(':');
    const width = Number(size);
    if (Number.isFinite(width) && width >= MIN_COLUMN_WIDTH) {
      widths[id] = width;
    }
  }
  return widths;
};

/**
 * Saved ids stay in their saved sequence. Unknown ids drop out. Columns the
 * save does not mention are appended in definition order. The actions column
 * stays last.
 */
export const resolveTransactionColumnOrder = (
  stored: readonly string[] | null,
  columnIds: readonly string[]
): string[] => {
  if (stored === null) return [...columnIds];
  const known = new Set(columnIds);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of stored) {
    if (id === TRANSACTION_ACTIONS_COLUMN_ID) continue;
    if (!known.has(id) || seen.has(id)) continue;
    seen.add(id);
    ordered.push(id);
  }
  for (const id of columnIds) {
    if (id === TRANSACTION_ACTIONS_COLUMN_ID || seen.has(id)) continue;
    ordered.push(id);
  }
  if (known.has(TRANSACTION_ACTIONS_COLUMN_ID)) {
    ordered.push(TRANSACTION_ACTIONS_COLUMN_ID);
  }
  return ordered;
};

/** Widths that match a column's default size are omitted so the default stays implicit. */
export const resolveTransactionColumnWidths = (
  stored: Record<string, number>,
  defaults: Record<string, number>
): Record<string, number> => {
  const widths: Record<string, number> = {};
  for (const [id, size] of Object.entries(stored)) {
    if (id === TRANSACTION_ACTIONS_COLUMN_ID) continue;
    if (!Object.hasOwn(defaults, id) || defaults[id] === size) continue;
    widths[id] = size;
  }
  return widths;
};

export const isTransactionColumnLayoutCustom = (
  order: readonly string[],
  widths: Record<string, number>,
  columnIds: readonly string[]
) => Object.keys(widths).length > 0 || !sameSequence(order, columnIds);

const arrayMove = (
  items: readonly string[],
  from: number,
  to: number
): string[] => {
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
};

/** Header drag. The actions column never moves and stays at the trailing edge. */
export const moveTransactionColumn = (
  order: readonly string[],
  activeId: string,
  overId: string
): string[] => {
  if (activeId === TRANSACTION_ACTIONS_COLUMN_ID || activeId === overId) {
    return [...order];
  }
  const from = order.indexOf(activeId);
  const to = order.indexOf(overId);
  if (from < 0 || to < 0) return [...order];
  const moved = arrayMove(order, from, to).filter(
    (id) => id !== TRANSACTION_ACTIONS_COLUMN_ID
  );
  return order.includes(TRANSACTION_ACTIONS_COLUMN_ID)
    ? [...moved, TRANSACTION_ACTIONS_COLUMN_ID]
    : moved;
};
