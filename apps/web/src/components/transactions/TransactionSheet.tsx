import { useRef, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@ploutizo/ui/components/sheet';
import type { TransactionRow } from '@ploutizo/validators';
import { ConfirmDestructiveDialog } from '@/components/ConfirmDestructiveDialog';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { TransactionForm } from './TransactionForm';
import type { ReactElement, ReactNode } from 'react';

interface TransactionSheetProps {
  open: boolean;
  transaction: TransactionRow | null; // null = create mode
  onSheetOpenChange: (open: boolean) => void;
  onClose: () => void;
  /**
   * Element rendered through `SheetTrigger` inside the sheet root, so it gets
   * trigger semantics (aria-haspopup, data-state, focus return) while page
   * content stays outside `Dialog.Root` — dialogs inside the root are marked
   * nested by Base UI and lose their backdrop overlay.
   */
  trigger?: ReactElement<{ children?: ReactNode }>;
}

export const TransactionSheet = ({
  open,
  transaction,
  onSheetOpenChange,
  onClose,
  trigger,
}: TransactionSheetProps) => {
  const isEditing = transaction !== null;
  const dirtyRef = useRef<() => boolean>(() => false);
  const [discardOpen, setDiscardOpen] = useState(false);

  // Dirty state needs no reset — the form remounts per session and registers a fresh getter.
  // Reset discard state on session change — adjusted during render to avoid an extra commit.
  const sessionKey = `${open ? 'open' : 'closed'}:${transaction?.id ?? 'new'}`;
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);
  if (prevSessionKey !== sessionKey) {
    setPrevSessionKey(sessionKey);
    setDiscardOpen(false);
  }

  const handleClose = () => {
    if (dirtyRef.current()) {
      setDiscardOpen(true);
    } else {
      onClose();
    }
  };

  const handleDiscard = () => {
    setDiscardOpen(false);
    onClose();
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(o) => {
          if (o) onSheetOpenChange(true);
          else handleClose();
        }}
      >
        {/* Base UI takes children from the Trigger, not the render element —
            pass the element's children through or they are dropped. */}
        {trigger ? (
          <SheetTrigger render={trigger}>{trigger.props.children}</SheetTrigger>
        ) : null}
        {/* 560px width per D-01: wider than AccountSheet (440px) to accommodate
            type-specific field groups + split section */}
        <SheetContent
          side="right"
          className="flex w-[min(100%,560px)]! max-w-[min(100%,560px)]! flex-col gap-0"
        >
          <SheetHeader className="border-b border-border px-6 py-4 pe-14">
            <SheetTitle>
              {isEditing ? 'Edit transaction' : 'Add transaction'}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {isEditing
                ? 'Edit transaction details and save your changes.'
                : 'Record a new transaction.'}
            </SheetDescription>
          </SheetHeader>

          {/* Mount only while open so a closed sheet cannot keep a stale form (D-09). */}
          {open ? (
            <AreaBoundary key={transaction?.id ?? 'new'} label="this form">
              <TransactionForm
                transaction={transaction}
                onClose={onClose}
                dirtyRef={dirtyRef}
              />
            </AreaBoundary>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDestructiveDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard changes?"
        description="You have unsaved changes. They will be lost if you close without saving."
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        onConfirm={handleDiscard}
      />
    </>
  );
};
