import { useClerk } from '@clerk/tanstack-react-start';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@ploutizo/ui/components/card';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { cn } from '@ploutizo/ui/lib/utils';

type ClerkCardFallbackProps = {
  title: string;
  subtitle?: string;
  /** Height classes for the placeholder, as for a production Clerk instance. */
  height: string;
  className?: string;
};

/**
 * Holds the place of a Clerk form until Clerk loads. The sizes copy Clerk's
 * card, so change them when its sign-in methods or fields change.
 */
export const ClerkCardFallback = ({
  title,
  subtitle,
  height,
  className,
}: ClerkCardFallbackProps) => {
  // Clerk adds a "Development mode" line under the form of a test instance.
  const hasDevNotice = useClerk().publishableKey.startsWith('pk_test_');

  return (
    <Card
      className={cn(
        'w-[25rem] max-w-[calc(100vw-2.5rem)] gap-8 px-[39px] pt-[31px] pb-8 text-center shadow-xl',
        className
      )}
    >
      <CardHeader className="px-0">
        <CardTitle className="text-[1.0625rem] leading-6 font-semibold">
          <h1>{title}</h1>
        </CardTitle>
        {subtitle ? (
          <CardDescription className="text-[0.8125rem] leading-[1.125rem] text-pretty">
            {subtitle}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className={cn('px-0', height, hasDevNotice && 'mb-7')}>
        <Skeleton className="h-full" />
      </CardContent>
    </Card>
  );
};
