import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHotkey } from '@tanstack/react-hotkeys';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CircleCheck, FileQuestion, Search, X } from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import { buttonVariants } from '@ploutizo/ui/components/button-variants';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@ploutizo/ui/components/empty';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@ploutizo/ui/components/input-group';
import { Kbd } from '@ploutizo/ui/components/kbd';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { Text } from '@ploutizo/ui/components/text';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@ploutizo/ui/components/tooltip';
import { useHotkeyDisplayLabel } from '@ploutizo/ui/hooks/use-hotkey-display-label';
import { cn } from '@ploutizo/ui/lib/utils';
import type { ImportDraft } from '@ploutizo/validators';
import { LoadError } from '@/components/LoadError';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { accountsQueryOptions } from '@/lib/data-access/accounts';
import { categoriesQueryOptions } from '@/lib/data-access/categories';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import { householdMembersQueryOptions } from '@/lib/data-access/household';
import { statementImportQueryOptions } from '@/lib/data-access/imports';
import { getApiErrorCode } from '@/lib/queryClient';
import { formatStatementDates } from '../statementDates';
import { StatementGrid } from './StatementGrid';
import { statementLineDates, toStatementLines } from './statementLines';
import type { ReactNode } from 'react';
import type { StatementLine } from './statementLines';

/** The card's name, with the file it came from a point or a tap away. */
const CardTitle = ({ draft }: { draft: ImportDraft }) => {
  const [isOpen, setIsOpen] = useState(false);
  if (!draft.fileName) return draft.account.name;
  return (
    <Tooltip open={isOpen} onOpenChange={setIsOpen}>
      <TooltipTrigger
        closeOnClick={false}
        className="max-w-full cursor-default truncate rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        // A phone can't point, so a tap opens it there.
        onClick={() => setIsOpen(true)}
      >
        {draft.account.name}
        <span className="sr-only">, from {draft.fileName}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        {draft.fileName}
      </TooltipContent>
    </Tooltip>
  );
};

const SEARCH_HOTKEY = 'Mod+F';

const SearchLines = ({
  search,
  onSearch,
}: {
  search: string;
  onSearch: (search: string) => void;
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const shortcutLabel = useHotkeyDisplayLabel(SEARCH_HOTKEY);
  // On a phone the box waits behind an icon.
  const [isShown, setIsShown] = useState(false);
  const show = () => {
    setIsShown(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  useHotkey(SEARCH_HOTKEY, show, { meta: { name: 'Search statement lines' } });

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn('ms-auto size-11 md:hidden', isShown && 'hidden')}
        aria-label="Search lines"
        onClick={show}
      >
        <Search aria-hidden="true" />
      </Button>
      <InputGroup
        className={cn(
          'max-md:h-11 max-md:basis-full md:ms-auto md:w-80',
          !isShown && 'max-md:hidden'
        )}
      >
        <InputGroupInput
          ref={inputRef}
          type="search"
          // "Close search" clears it on a phone.
          className="max-md:[&::-webkit-search-cancel-button]:hidden"
          value={search}
          placeholder="Search descriptions and notes"
          aria-label="Search descriptions and notes"
          onChange={(event) => onSearch(event.target.value)}
        />
        <InputGroupAddon>
          <Search aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupAddon align="inline-end" className="max-md:hidden">
          <Kbd>{shortcutLabel}</Kbd>
        </InputGroupAddon>
        <InputGroupAddon align="inline-end" className="md:hidden">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close search"
            onClick={() => {
              onSearch('');
              setIsShown(false);
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </>
  );
};

const NothingToReview = ({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) => (
  <Empty className="border border-dashed" role="status">
    <EmptyHeader>
      <EmptyMedia variant="icon">{icon}</EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    <EmptyContent className="flex-row justify-center">
      {children}
      <Link
        to="/new-import"
        className={cn(
          buttonVariants({
            variant: 'outline',
            className: 'max-md:h-11',
          })
        )}
      >
        Back to Import
      </Link>
    </EmptyContent>
  </Empty>
);

const useStatementImport = (importId: string) => {
  const importQuery = useQuery(statementImportQueryOptions(importId));
  const categoriesQuery = useQuery(categoriesQueryOptions);
  const membersQuery = useQuery(householdMembersQueryOptions);
  const accountsQuery = useQuery(accountsQueryOptions(true));
  const queries = [importQuery, categoriesQuery, membersQuery, accountsQuery];

  const draft =
    importQuery.data?.status === 'open' ? importQuery.data.draft : undefined;
  const categories = categoriesQuery.data;
  const members = membersQuery.data;
  const accounts = accountsQuery.data;
  const lines = useMemo((): StatementLine[] | undefined => {
    if (!draft || !categories || !members || !accounts) return undefined;
    return toStatementLines(draft, { categories, members, accounts });
  }, [draft, categories, members, accounts]);

  return {
    draft,
    lines,
    isAdded: importQuery.data?.status === 'added',
    isRemoved: getApiErrorCode(importQuery.error) === 'NOT_FOUND',
    hasFailed: queries.some(hasLoadFailed),
    isRetrying: queries.some(
      (query) => hasLoadFailed(query) && query.isFetching
    ),
    retry: () => {
      for (const query of queries) {
        if (hasLoadFailed(query)) void query.refetch();
      }
    },
  };
};

const StatementReview = ({ importId }: { importId: string }) => {
  const { draft, lines, isAdded, isRemoved, hasFailed, isRetrying, retry } =
    useStatementImport(importId);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const dates = lines ? statementLineDates(lines) : null;

  const body = (() => {
    if (isAdded) {
      return (
        <NothingToReview
          icon={<CircleCheck />}
          title="These lines are already added"
          description="Someone in your household finished this import."
        >
          <Link
            to="/transactions"
            className={buttonVariants({ className: 'max-md:h-11' })}
          >
            View transactions
          </Link>
        </NothingToReview>
      );
    }
    if (isRemoved) {
      return (
        <NothingToReview
          icon={<FileQuestion />}
          title="This import isn't here any more"
          description="Someone in your household may have removed it."
        />
      );
    }
    if (hasFailed) {
      return (
        <div className="flex flex-col gap-2">
          <LoadError
            label="this import"
            isRetrying={isRetrying}
            onRetry={retry}
          />
          <Text variant="body-sm" className="text-muted-foreground">
            Nothing is lost.
          </Text>
        </div>
      );
    }
    return <StatementGrid lines={lines} search={deferredSearch} />;
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          to="/new-import"
          aria-label="Back to Import"
          className={buttonVariants({
            variant: 'ghost',
            size: 'icon',
            className: 'max-md:size-11',
          })}
        >
          <ArrowLeft aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <Text as="h1" variant="h2" className="flex min-w-0">
            {draft ? <CardTitle draft={draft} /> : 'Import'}
          </Text>
          {dates ? (
            <Text variant="body-sm" className="text-muted-foreground">
              {formatStatementDates(dates)}
            </Text>
          ) : null}
          {!draft && !isAdded && !isRemoved && !hasFailed ? (
            <Skeleton className="mt-1 h-4 w-24" />
          ) : null}
        </div>
        {lines ? <SearchLines search={search} onSearch={setSearch} /> : null}
      </header>
      {body}
    </div>
  );
};

/** One import: its lines, already sorted into what needs attention and what doesn't. */
export const StatementReviewPage = ({ importId }: { importId: string }) => (
  <AreaBoundary label="this import">
    <StatementReview importId={importId} />
  </AreaBoundary>
);
