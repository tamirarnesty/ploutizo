import { writeCookie } from '@/lib/cookies/persistent-cookie';
import {
  TRANSACTION_COLUMN_ORDER_COOKIE,
  serializeTransactionColumnOrder,
} from '@/lib/prefs/transactionColumnLayout';

/** Saves a column order as an earlier visit would have. */
export const saveOrder = (order: string[]) =>
  writeCookie(
    TRANSACTION_COLUMN_ORDER_COOKIE,
    serializeTransactionColumnOrder(order)
  );
