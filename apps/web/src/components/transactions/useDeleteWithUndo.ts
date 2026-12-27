import { toast } from '@ploutizo/ui/components/sonner-api';
import {
  useDeleteTransaction,
  useRestoreTransaction,
} from '@/lib/data-access/transactions';
import { showFailureToast } from '@/lib/showFailureToast';

/** A second click would find nothing left to restore, and look like a failure. */
const once = (run: () => void) => {
  let ran = false;
  return () => {
    if (ran) return;
    ran = true;
    run();
  };
};

/**
 * Deletes a transaction, says how it went, and offers an undo. Both wait on the
 * promise because `mutate` drops its callbacks once the table is gone.
 */
export const useDeleteWithUndo = () => {
  const { mutateAsync: deleteTransaction, isPending } = useDeleteTransaction();
  const { mutateAsync: restoreTransaction } = useRestoreTransaction();

  const restore = (id: string) => {
    const toastId = `restore-${id}`;
    void restoreTransaction(id).then(
      () => toast.dismiss(toastId),
      () =>
        showFailureToast("Couldn't restore the transaction.", {
          id: toastId,
          onRetry: once(() => restore(id)),
        })
    );
  };

  const deleteWithUndo = (id: string) => {
    void deleteTransaction(id).then(
      () =>
        toast('Transaction deleted', {
          duration: 5000,
          action: { label: 'Undo', onClick: once(() => restore(id)) },
        }),
      () => showFailureToast("Couldn't delete this transaction. Try again.")
    );
  };

  return { deleteWithUndo, isPending };
};
