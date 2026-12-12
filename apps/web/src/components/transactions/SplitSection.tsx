import { useCallback, useState } from 'react';
import { Text } from '@ploutizo/ui/components/text';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@ploutizo/ui/components/toggle-group';
import { lrmSplit } from '@ploutizo/utils/assignee-split';
import { formatCurrency } from '@ploutizo/utils/currency';
import { memberFullLabel } from '@ploutizo/utils';
import type { OrgMember } from '@ploutizo/validators';
import { singleSelectToggle } from '@/lib/single-select-toggle';
import { AssigneeRow } from './AssigneeRow';
import type { AssigneeFormRow } from './types';

const SPLIT_MODES = ['percent', 'dollar'] as const;

type SplitMode = (typeof SPLIT_MODES)[number];

const isSplitMode = (value: string): value is SplitMode =>
  (SPLIT_MODES as readonly string[]).includes(value);

interface SplitSectionProps {
  value: AssigneeFormRow[];
  onChange: (assignees: AssigneeFormRow[]) => void;
  amountCents: number;
  orgMembers: OrgMember[];
}

export const SplitSection = ({
  value,
  onChange,
  amountCents,
  orgMembers,
}: SplitSectionProps) => {
  const [mode, setMode] = useState<SplitMode>('percent');

  const handleRemove = useCallback(
    (memberId: string) => {
      const newMemberIds = value
        .map((r) => r.memberId)
        .filter((id) => id !== memberId);
      onChange(
        newMemberIds.length === 0 ? [] : lrmSplit(amountCents, newMemberIds)
      );
    },
    [value, amountCents, onChange]
  );

  const handleRowChange = useCallback(
    (
      memberId: string,
      patch: Partial<Pick<AssigneeFormRow, 'amountCents' | 'percentage'>>
    ) => {
      const editedRow = {
        ...value.find((r) => r.memberId === memberId)!,
        ...patch,
      };
      const otherRows = value.filter((r) => r.memberId !== memberId);

      if (otherRows.length === 0) {
        onChange(value.map((r) => (r.memberId === memberId ? editedRow : r)));
        return;
      }

      if ('percentage' in patch) {
        const remainingPct = Math.max(0, 100 - editedRow.percentage);
        const remainingCents = Math.max(0, amountCents - editedRow.amountCents);
        const perPct = parseFloat((remainingPct / otherRows.length).toFixed(3));
        const perCents = Math.floor(remainingCents / otherRows.length);
        const centsRemainder = remainingCents - perCents * otherRows.length;
        const newOtherRows = otherRows.map((r, i) => ({
          ...r,
          percentage: perPct,
          amountCents: i < centsRemainder ? perCents + 1 : perCents,
        }));
        onChange(
          value.map((r) =>
            r.memberId === memberId
              ? editedRow
              : newOtherRows.find((nr) => nr.memberId === r.memberId)!
          )
        );
      } else if ('amountCents' in patch) {
        const remainingCents = Math.max(0, amountCents - editedRow.amountCents);
        const perCents = Math.floor(remainingCents / otherRows.length);
        const centsRemainder = remainingCents - perCents * otherRows.length;
        const newOtherRows = otherRows.map((r, i) => {
          const cents = i < centsRemainder ? perCents + 1 : perCents;
          return {
            ...r,
            amountCents: cents,
            percentage:
              amountCents > 0
                ? parseFloat(((cents / amountCents) * 100).toFixed(3))
                : 0,
          };
        });
        onChange(
          value.map((r) =>
            r.memberId === memberId
              ? editedRow
              : newOtherRows.find((nr) => nr.memberId === r.memberId)!
          )
        );
      } else {
        onChange(value.map((r) => (r.memberId === memberId ? editedRow : r)));
      }
    },
    [value, onChange, amountCents]
  );

  const totalPct = value.reduce((sum, r) => sum + r.percentage, 0);
  const totalAmountCents = value.reduce((sum, r) => sum + r.amountCents, 0);

  return (
    <div className="flex flex-col gap-4">
      {/* Header: label + % | $ toggle */}
      <div className="flex items-center justify-between">
        <Text variant="label">Split</Text>
        <ToggleGroup
          value={[mode]}
          onValueChange={singleSelectToggle(isSplitMode, setMode)}
          variant="outline"
        >
          <ToggleGroupItem value="percent" className="h-7 px-2.5 text-xs">
            %
          </ToggleGroupItem>
          <ToggleGroupItem value="dollar" className="h-7 px-2.5 text-xs">
            $
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {/* Assignee list or empty state */}
      {value.length === 0 ? (
        <Text variant="body-sm" className="text-muted-foreground">
          No assignees yet. Add one to split this transaction.
        </Text>
      ) : (
        <div className="flex flex-col gap-2">
          {value.map((row) => {
            const member = orgMembers.find((m) => m.id === row.memberId);
            return (
              <AssigneeRow
                key={row.memberId}
                memberId={row.memberId}
                memberName={member ? memberFullLabel(member) : null}
                imageUrl={member?.imageUrl}
                amountCents={row.amountCents}
                percentage={row.percentage}
                mode={mode}
                totalCents={amountCents}
                onChange={handleRowChange}
                onRemove={handleRemove}
              />
            );
          })}
        </div>
      )}

      {/* Totals row */}
      <div className="flex items-center justify-between gap-2">
        <Text variant="caption" className="text-muted-foreground tabular-nums">
          Total: {totalPct.toFixed(1)}% · {formatCurrency(totalAmountCents)}
        </Text>
        {value.length > 0 && Math.abs(totalPct - 100) > 0.5 ? (
          <Text variant="caption" className="text-destructive">
            Percentages must add up to 100%.
          </Text>
        ) : null}
      </div>
    </div>
  );
};
