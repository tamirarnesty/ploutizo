import { CircleQuestionMark } from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import { CardDescription } from '@ploutizo/ui/components/card';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@ploutizo/ui/components/popover';
import { DashboardCard } from '@/components/dashboard/DashboardCard';
import type { ReactNode } from 'react';

type DashboardLiveCardProps = {
  title: string;
  /** Lowercase noun phrase for the error message, e.g. "card balances". */
  label: string;
  description?: string;
  /** Right-hand header content; render it as a `CardAction`. */
  action?: ReactNode;
  isLoading: boolean;
  isError: boolean;
  className?: string;
  children: ReactNode;
};

/** Dashboard card for the sections that ignore any date range: adds an all-time hint to the title. */
export const DashboardLiveCard = ({
  title,
  label,
  description,
  action,
  isLoading,
  isError,
  className,
  children,
}: DashboardLiveCardProps) => (
  <DashboardCard
    title={title}
    label={label}
    titleAddon={
      // Popover, not Tooltip: tooltips never open on touch.
      <Popover>
        <PopoverTrigger
          openOnHover
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`About ${title}`}
              className="text-muted-foreground"
            />
          }
        >
          <CircleQuestionMark />
        </PopoverTrigger>
        <PopoverContent side="top" className="w-auto px-2 py-1 text-xs">
          All time
        </PopoverContent>
      </Popover>
    }
    header={
      <>
        {description ? (
          <CardDescription className="text-xs leading-normal">
            {description}
          </CardDescription>
        ) : null}
        {action}
      </>
    }
    isBusy={isLoading}
    isError={isError}
    className={className}
  >
    {children}
  </DashboardCard>
);
