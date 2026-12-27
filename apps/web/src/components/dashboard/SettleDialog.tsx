import { useMemo } from 'react';
import { Dialog, DialogContent } from '@ploutizo/ui/components/dialog';
import type { SettlementAccountRow } from '@ploutizo/validators';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { SettleDialogForm } from '@/components/dashboard/settle-dialog/SettleDialogForm';
import type { PayToward } from '@/components/dashboard/settleFormSchema';

export interface SettleDialogProps {
  open: boolean;
  account: SettlementAccountRow | null;
  onClose: () => void;
  initialPayToward?: PayToward | null;
}

export const SettleDialog = ({
  open,
  account,
  onClose,
  initialPayToward,
}: SettleDialogProps) => {
  const resolvedPayToward = useMemo((): PayToward | null => {
    if (!account) return null;
    if (initialPayToward) return initialPayToward;
    return (
      [...account.members]
        .sort((a, b) => a.member.id.localeCompare(b.member.id))
        .at(0)?.member.id ?? 'shared'
    );
  }, [account, initialPayToward]);

  if (!open && !account) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {account && resolvedPayToward ? (
          <AreaBoundary
            key={`${account.account.id}:${resolvedPayToward}`}
            label="this form"
          >
            <SettleDialogForm
              account={account}
              initialPayToward={resolvedPayToward}
              onClose={onClose}
            />
          </AreaBoundary>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
