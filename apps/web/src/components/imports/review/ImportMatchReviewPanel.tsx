import { memo } from 'react';
import { Button } from '@ploutizo/ui/components/button';
import { Text } from '@ploutizo/ui/components/text';
import {
  IMPORT_MATCH_ISSUE_COPY,
  deriveImportMatchReviewUiState,
} from '@ploutizo/utils';
import type { ImportMatchCandidate } from '@ploutizo/utils';
import {
  formatImportMatchCopy,
  formatImportMatchTarget,
} from '../lib/importPresentation';
import { useImportDraftRowEvaluation } from './ImportDraftReviewContext';
import { useImportReviewRowScope } from './ImportReviewRowScope';
import type { ReactNode } from 'react';

interface ImportMatchReviewPanelProps {
  disabled: boolean;
  onAcceptAdvisory: (transactionId: string) => void;
  onDismissMatch: () => void;
}

const MatchTarget = ({
  match,
  children,
}: {
  match: ImportMatchCandidate;
  children: ReactNode;
}) => (
  <div className="min-w-0">
    <Text variant="body-sm">{formatImportMatchTarget(match)}</Text>
    <Text variant="body-sm" className="text-muted-foreground">
      {children}
    </Text>
  </div>
);

export const ImportMatchReviewPanel = memo(
  ({
    disabled,
    onAcceptAdvisory,
    onDismissMatch,
  }: ImportMatchReviewPanelProps) => {
    const { rowId, row } = useImportReviewRowScope();
    const evaluation = useImportDraftRowEvaluation(rowId);
    const ui = deriveImportMatchReviewUiState(row, evaluation?.match);

    const dismissLabel = ui.canClear
      ? 'Clear match'
      : ui.offers.length > 1
        ? 'None of these'
        : 'Not a match';
    const issueCopies = ui.issues
      .map((issue) => ({ issue, copy: IMPORT_MATCH_ISSUE_COPY[issue] }))
      .filter(({ copy }) => copy);
    if (issueCopies.length === 0 && !ui.matched && ui.offers.length === 0) {
      return null;
    }

    return (
      // The table scrolls sideways on a phone; the choices must not.
      <div className="flex max-w-72 flex-col gap-2 sm:max-w-none">
        {issueCopies.map(({ issue, copy }) => (
          <Text
            key={issue}
            variant="body-sm"
            className="text-warning-foreground"
          >
            {copy}
          </Text>
        ))}
        {ui.matched ? (
          <MatchTarget match={ui.matched}>
            {formatImportMatchCopy(ui.matched.explanation)}
          </MatchTarget>
        ) : null}
        {ui.offers.length > 0 ? (
          <ul className="flex flex-col gap-2" aria-label="Possible matches">
            {ui.offers.map((offer) => (
              <li
                key={offer.transactionId}
                className="flex flex-wrap items-center gap-x-4 gap-y-2"
              >
                <MatchTarget match={offer}>{offer.explanation}</MatchTarget>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={disabled}
                  aria-label={`Use this match: ${formatImportMatchTarget(offer)}`}
                  onClick={() => onAcceptAdvisory(offer.transactionId)}
                >
                  Use this match
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {ui.canDismiss || ui.canClear ? (
          <Button
            type="button"
            size="xs"
            variant={ui.canClear ? 'outline' : 'ghost'}
            className="self-start"
            disabled={disabled}
            onClick={onDismissMatch}
          >
            {dismissLabel}
          </Button>
        ) : null}
      </div>
    );
  }
);

ImportMatchReviewPanel.displayName = 'ImportMatchReviewPanel';
