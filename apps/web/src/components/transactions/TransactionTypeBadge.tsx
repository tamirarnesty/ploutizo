import { Badge } from '@ploutizo/ui/components/badge';
import { cn } from '@ploutizo/ui/lib/utils';
import type { TransactionType } from '@ploutizo/types';

const TYPE_BADGE_VARIANT = {
  expense: 'destructive',
  income: 'success',
  transfer: 'secondary',
  settlement: 'highlight-1',
  refund: 'highlight-2',
  contribution: 'highlight-3',
} as const satisfies Record<TransactionType, string>;

// Internal transaction types rendered at reduced opacity in type badges
const isInternalType = (t: string) =>
  ['transfer', 'settlement', 'contribution'].includes(t);

export const TransactionTypeBadge = ({ type }: { type: TransactionType }) => (
  <Badge
    variant={TYPE_BADGE_VARIANT[type]}
    className={cn(isInternalType(type) && 'opacity-60')}
  >
    {type.charAt(0).toUpperCase() + type.slice(1)}
  </Badge>
);
