import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@ploutizo/ui/components/avatar';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { Text } from '@ploutizo/ui/components/text';
import { LoadError } from '@/components/LoadError';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import { useGetHouseholdOverview } from '@/lib/data-access/household';

export const HouseholdOverviewSection = () => {
  const overviewQuery = useGetHouseholdOverview();
  const { data: overview, isLoading } = overviewQuery;

  return (
    <section className="flex flex-col gap-3">
      <Text as="h2" variant="h3">
        Household
      </Text>
      {hasLoadFailed(overviewQuery) ? (
        <LoadError
          label="the household"
          isRetrying={overviewQuery.isFetching}
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : isLoading ? (
        <Skeleton className="h-10 w-48" />
      ) : (
        <div className="flex items-center gap-3">
          <Avatar className="size-10">
            <AvatarImage src={overview?.imageUrl ?? undefined} />
            <AvatarFallback>
              {overview?.name?.charAt(0).toUpperCase() ?? 'H'}
            </AvatarFallback>
          </Avatar>
          <Text as="span" variant="body-sm" className="font-semibold">
            {overview?.name ?? '—'}
          </Text>
        </div>
      )}
    </section>
  );
};
