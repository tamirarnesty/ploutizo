import { useCallback, useMemo } from 'react';
import {
  readCookie,
  useCookie,
  writeCookie,
} from '@/lib/cookies/persistent-cookie';
import {
  TRANSACTION_COLUMN_IDS,
  TRANSACTION_COLUMN_ORDER_COOKIE,
  TRANSACTION_COLUMN_SIZES,
  TRANSACTION_COLUMN_WIDTHS_COOKIE,
  isTransactionColumnLayoutCustom,
  moveTransactionColumn,
  parseTransactionColumnOrder,
  parseTransactionColumnWidths,
  resolveTransactionColumnOrder,
  resolveTransactionColumnWidths,
  serializeTransactionColumnOrder,
  serializeTransactionColumnWidths,
} from '@/lib/prefs/transactionColumnLayout';
import type {
  ColumnOrderState,
  ColumnSizingState,
  Updater,
} from '@tanstack/react-table';

const orderFrom = (value: string | undefined): ColumnOrderState =>
  resolveTransactionColumnOrder(
    parseTransactionColumnOrder(value),
    TRANSACTION_COLUMN_IDS
  );

const widthsFrom = (value: string | undefined): ColumnSizingState =>
  resolveTransactionColumnWidths(
    parseTransactionColumnWidths(value),
    TRANSACTION_COLUMN_SIZES
  );

const commitOrder = (order: readonly string[]) => {
  const resolved = resolveTransactionColumnOrder(order, TRANSACTION_COLUMN_IDS);
  const isCustom = isTransactionColumnLayoutCustom(
    resolved,
    {},
    TRANSACTION_COLUMN_IDS
  );
  writeCookie(
    TRANSACTION_COLUMN_ORDER_COOKIE,
    isCustom ? serializeTransactionColumnOrder(resolved) : ''
  );
};

const commitWidths = (widths: ColumnSizingState) => {
  writeCookie(
    TRANSACTION_COLUMN_WIDTHS_COOKIE,
    serializeTransactionColumnWidths(
      resolveTransactionColumnWidths(widths, TRANSACTION_COLUMN_SIZES)
    )
  );
};

const currentOrder = () =>
  orderFrom(readCookie(TRANSACTION_COLUMN_ORDER_COOKIE));

const currentWidths = () =>
  widthsFrom(readCookie(TRANSACTION_COLUMN_WIDTHS_COOKIE));

export const useTransactionColumnLayout = () => {
  const storedOrder = useCookie(TRANSACTION_COLUMN_ORDER_COOKIE);
  const storedWidths = useCookie(TRANSACTION_COLUMN_WIDTHS_COOKIE);

  const columnOrder = useMemo(() => orderFrom(storedOrder), [storedOrder]);
  const columnSizing = useMemo(() => widthsFrom(storedWidths), [storedWidths]);
  const isCustom = isTransactionColumnLayoutCustom(
    columnOrder,
    columnSizing,
    TRANSACTION_COLUMN_IDS
  );

  const onColumnOrderChange = useCallback(
    (updater: Updater<ColumnOrderState>) => {
      commitOrder(
        typeof updater === 'function' ? updater(currentOrder()) : updater
      );
    },
    []
  );

  const onColumnSizingChange = useCallback(
    (updater: Updater<ColumnSizingState>) => {
      commitWidths(
        typeof updater === 'function' ? updater(currentWidths()) : updater
      );
    },
    []
  );

  const moveColumn = useCallback((activeId: string, overId: string) => {
    commitOrder(moveTransactionColumn(currentOrder(), activeId, overId));
  }, []);

  const reset = useCallback(() => {
    commitOrder(TRANSACTION_COLUMN_IDS);
    commitWidths({});
  }, []);

  return {
    columnOrder,
    columnSizing,
    isCustom,
    moveColumn,
    onColumnOrderChange,
    onColumnSizingChange,
    reset,
  };
};
