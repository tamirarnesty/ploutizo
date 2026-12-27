import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@ploutizo/ui/components/card';
import { cn } from '@ploutizo/ui/lib/utils';
import { DashboardCardError } from './DashboardCardError';
import type { ReactNode } from 'react';

type DashboardCardProps = {
  title: string;
  /** Lowercase noun phrase for the error message, e.g. "card balances". */
  label: string;
  /** Inline after the title, e.g. a hint popover. */
  titleAddon?: ReactNode;
  /** Header content after the title: `CardDescription`, `CardAction`. */
  header?: ReactNode;
  isBusy: boolean;
  /** Replaces the body with an error message. */
  isError: boolean;
  className?: string;
  children: ReactNode;
};

/** Frame shared by every Dashboard card: title row, header content, and the error body. */
export const DashboardCard = ({
  title,
  label,
  titleAddon,
  header,
  isBusy,
  isError,
  className,
  children,
}: DashboardCardProps) => (
  <Card aria-busy={isBusy} className={cn('w-full gap-0 py-0', className)}>
    <CardHeader className="gap-x-3 gap-y-1 border-b border-border px-3.5 pt-3 [.border-b]:pb-3">
      <CardTitle className="flex items-center gap-0.5 text-lg leading-tight">
        {title}
        {titleAddon}
      </CardTitle>
      {header}
    </CardHeader>
    {isError ? (
      <CardContent className="px-3.5 py-6">
        <DashboardCardError label={label} />
      </CardContent>
    ) : (
      children
    )}
  </Card>
);
