import { Link } from '@tanstack/react-router';
import { CircleAlert, FileText, X } from 'lucide-react';
import { cn } from '@ploutizo/ui/lib/utils';
import {
  Alert,
  AlertAction,
  AlertDescription,
} from '@ploutizo/ui/components/alert';
import { Button } from '@ploutizo/ui/components/button';
import { buttonVariants } from '@ploutizo/ui/components/button-variants';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemMedia,
  ItemTitle,
} from '@ploutizo/ui/components/item';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { Progress } from '@ploutizo/ui/components/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ploutizo/ui/components/select';
import { Spinner } from '@ploutizo/ui/components/spinner';
import { formatBytes } from '@ploutizo/ui/hooks/use-file-upload';
import { formatAccountLabel } from '@ploutizo/utils';
import type { ImportCard } from '@ploutizo/validators';
import { NOT_A_STATEMENT } from './statementFile';
import { useOpenStatement } from './useOpenStatement';
import type { ReactNode } from 'react';
import type { StatementOutcome } from './useOpenStatement';

// Room for the button, and for its larger size on a phone.
const WITH_ACTION =
  'content-center has-data-[slot=alert-action]:pr-26 max-md:min-h-15';

const CenteredAction = ({ children }: { children: ReactNode }) => (
  <AlertAction className="inset-y-0 flex items-center">{children}</AlertAction>
);

const FileProblem = ({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) => (
  <ItemFooter>
    <Alert variant="destructive" className={cn(action && WITH_ACTION)}>
      <CircleAlert aria-hidden="true" />
      <AlertDescription>{children}</AlertDescription>
      {action ? <CenteredAction>{action}</CenteredAction> : null}
    </Alert>
  </ItemFooter>
);

const ReconnectingNotice = ({
  isSending,
  onTryNow,
}: {
  isSending: boolean;
  onTryNow: () => void;
}) => (
  <ItemFooter>
    <Alert className={WITH_ACTION}>
      <Spinner role="presentation" aria-label={undefined} />
      <AlertDescription>Connection lost. Trying again…</AlertDescription>
      <CenteredAction>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-md:h-11"
          disabled={isSending}
          focusableWhenDisabled
          onClick={onTryNow}
        >
          Try now
        </Button>
      </CenteredAction>
    </Alert>
  </ItemFooter>
);

const UploadFailure = ({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => void;
}) => (
  <FileProblem
    action={
      <LoadingButton
        type="button"
        variant="outline"
        size="sm"
        className="max-md:h-11"
        loading={isRetrying}
        focusableWhenDisabled
        onClick={onRetry}
      >
        Try again
      </LoadingButton>
    }
  >
    Couldn't upload this file.
  </FileProblem>
);

const OutcomeNotice = ({
  outcome,
  cards,
}: {
  outcome: StatementOutcome;
  cards: readonly ImportCard[] | undefined;
}) => {
  switch (outcome.kind) {
    case 'problem':
      return <FileProblem>{outcome.problem}</FileProblem>;
    case 'not_a_statement':
      return <FileProblem>{NOT_A_STATEMENT}</FileProblem>;
    case 'unknown_layout':
      return <FileProblem>This file's layout isn't supported yet.</FileProblem>;
    case 'card_needed':
      if (!cards) {
        return (
          <ItemFooter>
            <Alert>
              <AlertDescription>
                Cards haven't loaded, so you can't select one yet.
              </AlertDescription>
            </Alert>
          </ItemFooter>
        );
      }
      return cards.length > 0 ? null : (
        <FileProblem>
          No credit card to import to.{' '}
          <Link to="/accounts">Add a credit card</Link>, then upload the file
          again.
        </FileProblem>
      );
    case 'card_busy':
      return (
        <ItemFooter>
          <Alert className={WITH_ACTION}>
            <AlertDescription>
              {outcome.cardName} already has an open import. Finish it first.
            </AlertDescription>
            <CenteredAction>
              <Link
                to="/new-import/$importId"
                params={{ importId: outcome.importId }}
                aria-label={`Review ${outcome.cardName}`}
                className={cn(
                  buttonVariants({
                    variant: 'outline',
                    size: 'sm',
                    className: 'max-md:h-11',
                  })
                )}
              >
                Review
              </Link>
            </CenteredAction>
          </Alert>
        </ItemFooter>
      );
    case 'opened':
      return null;
  }
};

const cardQuestion = (cardLastFours: readonly string[]) => {
  if (cardLastFours.length === 0) return 'No card number found';
  if (cardLastFours.length > 1) return 'More than one card number found';
  return `For the card ending in ${cardLastFours[0]}`;
};

const CardSelect = ({
  fileName,
  cards,
  onPick,
}: {
  fileName: string;
  cards: readonly ImportCard[];
  onPick: (accountId: string) => void;
}) => (
  <Select
    items={cards.map((card) => ({
      value: card.id,
      label: formatAccountLabel(card),
    }))}
    onValueChange={(accountId: string | null) => {
      if (accountId) onPick(accountId);
    }}
  >
    <SelectTrigger
      aria-label={`Select card for ${fileName}`}
      className="max-md:data-[size=default]:h-11"
    >
      <SelectValue placeholder="Select card" />
    </SelectTrigger>
    <SelectContent>
      {cards.map((card) => (
        <SelectItem key={card.id} value={card.id}>
          {formatAccountLabel(card)}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

interface StatementFileRowProps {
  file: File;
  /** Undefined until the cards have loaded. */
  cards: readonly ImportCard[] | undefined;
  onOpened: (importId: string) => void;
  onRemove: () => void;
}

/** One chosen file: how it is going, or what is in the way and what to do. */
export const StatementFileRow = ({
  file,
  cards,
  onOpened,
  onRemove,
}: StatementFileRowProps) => {
  const { outcome, isReconnecting, hasFailed, isPending, send } =
    useOpenStatement(file, onOpened);
  const isUploading = isPending && !isReconnecting;
  const size = formatBytes(file.size, 0);
  const detail =
    outcome?.kind === 'card_needed'
      ? cardQuestion(outcome.cardLastFours)
      : size;

  return (
    <Item variant="outline" render={<li />}>
      <ItemMedia
        variant="icon"
        className="size-10 rounded-md border bg-muted/50 text-muted-foreground"
      >
        <FileText aria-hidden="true" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="block max-w-full truncate">{file.name}</ItemTitle>
        <ItemDescription role="status" className="line-clamp-none">
          {isUploading ? 'Uploading…' : detail}
        </ItemDescription>
        {isUploading ? (
          <Progress value={null} aria-label={`Uploading ${file.name}`} />
        ) : null}
      </ItemContent>
      <ItemActions>
        {outcome?.kind === 'card_needed' && cards && cards.length > 0 ? (
          <CardSelect fileName={file.name} cards={cards} onPick={send} />
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="max-md:size-11"
          aria-label={`Remove ${file.name}`}
          onClick={onRemove}
        >
          <X aria-hidden="true" />
        </Button>
      </ItemActions>

      {isReconnecting ? (
        <ReconnectingNotice isSending={isPending} onTryNow={() => send()} />
      ) : null}
      {hasFailed ? (
        <UploadFailure isRetrying={isPending} onRetry={() => send()} />
      ) : null}
      {outcome ? <OutcomeNotice outcome={outcome} cards={cards} /> : null}
    </Item>
  );
};
