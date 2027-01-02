import { Landmark, Link2 } from 'lucide-react';
import { Text } from '@ploutizo/ui/components/text';
import { cn } from '@ploutizo/ui/lib/utils';
import { memberFullLabel } from '@ploutizo/utils';
import { formatCurrency } from '@ploutizo/utils/currency';
import type { ImportRowReviewBlocker } from '@ploutizo/types';
import { CategoryBadge } from '@/components/categories/CategoryBadge';
import { MemberAvatarGroup } from '@/components/members/MemberAvatarGroup';
import { TransactionTypeBadge } from '@/components/transactions/TransactionTypeBadge';
import { formatStatementDay } from '../statementDates';
import { isMoneyIn } from './statementLines';
import type { ReactNode } from 'react';
import type { StatementLine } from './statementLines';

type CellProps = { line: StatementLine };

/** Marks the cell around it as the one to answer, which colours it yellow. */
const Question = ({ children }: { children: ReactNode }) => (
  <span data-question className="text-muted-foreground italic">
    {children}
  </span>
);

const Unreadable = ({
  text,
  label,
}: {
  text: string | null;
  label: string;
}) => <Question>{text?.trim() ? text : label}</Question>;

const asks = (line: StatementLine, question: ImportRowReviewBlocker) =>
  line.questions.includes(question);

export const LineDate = ({ line }: CellProps) =>
  line.date === null ? (
    <Unreadable text={line.fileDate} label="Select date" />
  ) : (
    <span className="whitespace-nowrap text-muted-foreground">
      {formatStatementDay(line.date)}
    </span>
  );

export const LineType = ({ line }: CellProps) =>
  line.type ? (
    <TransactionTypeBadge type={line.type} />
  ) : (
    <Question>Select type</Question>
  );

const LinkIcon = ({ line }: CellProps) => {
  const mayRepeat = asks(line, 'match');
  if (line.group !== 'matched' && !mayRepeat) return null;
  return (
    <Link2
      role="img"
      aria-label={mayRepeat ? 'Review match' : 'Matched'}
      data-question={mayRepeat || undefined}
      className="size-4 shrink-0 text-muted-foreground"
    />
  );
};

export const LineDescription = ({ line }: CellProps) => (
  <span className="flex min-w-0 items-center justify-between gap-2">
    <span className="min-w-0 truncate font-semibold">
      {line.description ?? <Question>Enter description</Question>}
    </span>
    <LinkIcon line={line} />
  </span>
);

export const LineCategory = ({ line }: CellProps) => {
  if (line.type === 'settlement') {
    const asksWhoPaid = !line.paidFrom && asks(line, 'settlement');
    if (!line.paidFrom && !asksWhoPaid) return null;
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <Landmark
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
        {asksWhoPaid ? (
          <Question>Select account</Question>
        ) : (
          <span className="truncate">From {line.paidFrom}</span>
        )}
      </span>
    );
  }
  if (asks(line, 'refund_link')) return <Question>Select purchase</Question>;
  if (line.category) {
    return (
      <CategoryBadge
        name={line.category.name}
        icon={line.category.icon}
        colour={line.category.colour}
      />
    );
  }
  if (line.hasArchivedCategory) {
    return <span className="text-muted-foreground">Archived category</span>;
  }
  return asks(line, 'category') ? <Question>Select category</Question> : null;
};

export const LineAssignees = ({ line }: CellProps) =>
  asks(line, 'assignee') ? (
    <Question>Select assignee</Question>
  ) : (
    <MemberAvatarGroup
      members={line.assignees.map((member) => ({
        id: member.id,
        name: memberFullLabel(member),
        imageUrl: member.imageUrl,
      }))}
      withTooltips
      emptyFallback={null}
    />
  );

/** Money in has a plus. Money out, which is most of a statement, has no sign. */
export const LineAmount = ({ line }: CellProps) => {
  if (line.amount === null) {
    return <Unreadable text={line.fileAmount} label="Enter amount" />;
  }
  const hasPlus = isMoneyIn(line);
  return (
    <span
      className={cn(
        'font-medium whitespace-nowrap tabular-nums',
        hasPlus && 'text-success-foreground'
      )}
    >
      {hasPlus ? '+' : ''}
      {formatCurrency(line.amount)}
    </span>
  );
};

/** A whole line in one cell of two rows, for a phone. */
export const LineOnPhone = ({ line }: CellProps) => (
  <div className="flex flex-col gap-1 py-1">
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 truncate font-semibold">
          {line.description ?? <Question>Enter description</Question>}
        </span>
        {/* Below, the line says "Review match" in words, so once is enough. */}
        <span className="contents" aria-hidden={asks(line, 'match')}>
          <LinkIcon line={line} />
        </span>
        {line.type === 'expense' ? null : <LineType line={line} />}
      </span>
      <LineAmount line={line} />
    </div>
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        {asks(line, 'match') ? (
          <Question>Review match</Question>
        ) : (
          <LineCategory line={line} />
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <LineDate line={line} />
        <LineAssignees line={line} />
      </span>
    </div>
    {line.note ? (
      <Text variant="caption" className="truncate">
        {line.note}
      </Text>
    ) : null}
  </div>
);
