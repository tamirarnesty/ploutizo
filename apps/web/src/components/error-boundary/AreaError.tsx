import { Button } from '@ploutizo/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@ploutizo/ui/components/empty';

type AreaErrorProps = {
  /** Lowercase noun phrase for what failed, e.g. "card balances". */
  label: string;
  onRetry: () => void;
  className?: string;
};

export const AreaError = ({ label, onRetry, className }: AreaErrorProps) => (
  <Empty role="alert" className={className}>
    <EmptyHeader>
      <EmptyTitle>Couldn't show {label}</EmptyTitle>
      <EmptyDescription>Something unexpected went wrong.</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </EmptyContent>
  </Empty>
);
