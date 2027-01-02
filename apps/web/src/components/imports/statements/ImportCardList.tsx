import { Link } from '@tanstack/react-router';
import { CreditCard } from 'lucide-react';
import { cn } from '@ploutizo/ui/lib/utils';
import { buttonVariants } from '@ploutizo/ui/components/button-variants';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@ploutizo/ui/components/item';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import type { ImportCard } from '@ploutizo/validators';
import { formatStatementDates, formatStatementDay } from './statementDates';

const LIST_CLASS_NAME = 'gap-0 divide-y rounded-xl border';

const openImportSummary = (needsAttention: number, ready: number) => {
  if (needsAttention === 0) {
    return ready === 0 ? 'All lines matched' : `${ready} ready to add`;
  }
  const verb = needsAttention === 1 ? 'needs' : 'need';
  return `${needsAttention} ${verb} attention, ${ready} ready to add`;
};

const OpenImport = ({
  cardName,
  openImport: { id, dates, needsAttentionCount, readyCount },
}: {
  cardName: string;
  openImport: ImportCard['openImports'][number];
}) => {
  const label = dates ? formatStatementDates(dates) : 'No readable dates';
  return (
    <Item variant="muted" render={<div />}>
      <ItemContent>
        <ItemTitle>{label}</ItemTitle>
        <ItemDescription>
          {openImportSummary(needsAttentionCount, readyCount)}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Link
          to="/new-import/$importId"
          params={{ importId: id }}
          aria-label={`Review ${cardName}, ${label}`}
          className={cn(
            buttonVariants({
              variant: 'outline',
              className: 'max-md:h-11',
            })
          )}
        >
          Review
        </Link>
      </ItemActions>
    </Item>
  );
};

/** Every card, the date it is up to, and its open imports inside it. */
export const ImportCardList = ({ cards }: { cards: readonly ImportCard[] }) => (
  <ItemGroup className={LIST_CLASS_NAME}>
    {cards.map(({ id, name, lastFour, upTo, openImports }) => (
      <Item key={id} className="rounded-none">
        <ItemMedia variant="icon" className="text-muted-foreground">
          <CreditCard aria-hidden="true" />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>
            {name}
            {lastFour ? (
              <span className="font-normal text-muted-foreground">
                ••{lastFour}
              </span>
            ) : null}
          </ItemTitle>
        </ItemContent>
        {upTo ? (
          <ItemDescription>
            Imported to {formatStatementDay(upTo)}
          </ItemDescription>
        ) : null}
        {openImports.length > 0 ? (
          <ItemFooter className="flex-col">
            {openImports.map((openImport) => (
              <OpenImport
                key={openImport.id}
                cardName={name}
                openImport={openImport}
              />
            ))}
          </ItemFooter>
        ) : null}
      </Item>
    ))}
  </ItemGroup>
);

export const ImportCardListSkeleton = () => (
  <ItemGroup className={LIST_CLASS_NAME}>
    {['w-32', 'w-24', 'w-28'].map((width) => (
      <Item key={width} className="h-11 rounded-none">
        <Skeleton className="size-4" />
        <Skeleton className={`h-4 ${width}`} />
        <Skeleton className="ms-auto h-4 w-20" />
      </Item>
    ))}
  </ItemGroup>
);
