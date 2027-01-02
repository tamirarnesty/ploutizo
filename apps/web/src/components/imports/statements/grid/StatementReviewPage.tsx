import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useHotkey } from '@tanstack/react-hotkeys';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  CircleCheck,
  FileQuestion,
  FileText,
  Search,
  X,
} from 'lucide-react';
import { Button } from '@ploutizo/ui/components/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@ploutizo/ui/components/collapsible';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@ploutizo/ui/components/popover';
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
import { useHotkeyDisplayLabel } from '@ploutizo/ui/hooks/use-hotkey-display-label';
import { cn } from '@ploutizo/ui/lib/utils';
import { LoadError } from '@/components/LoadError';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { accountsQueryOptions } from '@/lib/data-access/accounts';
import { categoriesQueryOptions } from '@/lib/data-access/categories';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import { householdMembersQueryOptions } from '@/lib/data-access/household';
import { statementImportQueryOptions } from '@/lib/data-access/imports';
import { getApiErrorCode } from '@/lib/queryClient';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatStatementDates } from '../statementDates';
import { StatementGrid } from './StatementGrid';
import { statementLineDates, toStatementLines } from './statementLines';
import type { ComponentProps, ReactNode } from 'react';
import type { StatementLine } from './statementLines';

/** The file it came from. A popover, not a tooltip: those never open on touch. */
const SourceFile = ({ fileName }: { fileName: string }) => (
  <Popover>
    <PopoverTrigger
      openOnHover
      render={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`File: ${fileName}`}
          className="text-muted-foreground max-md:-my-2 max-md:-ms-2 max-md:size-11"
        />
      }
    >
      <FileText aria-hidden="true" />
    </PopoverTrigger>
    <PopoverContent
      align="start"
      className="w-auto max-w-72 px-2 py-1 text-xs wrap-anywhere"
    >
      {fileName}
    </PopoverContent>
  </Popover>
);

interface SearchProps {
  search: string;
  onSearch: (search: string) => void;
}

const SEARCH_LABEL = 'Search descriptions and notes';

const SearchInput = ({
  search,
  onSearch,
  children,
  ...props
}: SearchProps & ComponentProps<typeof InputGroupInput>) => (
  <InputGroup className="max-md:h-11 md:ms-auto md:w-80">
    <InputGroupInput
      type="search"
      value={search}
      placeholder={`${SEARCH_LABEL}…`}
      aria-label={SEARCH_LABEL}
      onChange={(event) => onSearch(event.target.value)}
      {...props}
    />
    <InputGroupAddon>
      <Search aria-hidden="true" />
    </InputGroupAddon>
    {children}
  </InputGroup>
);

const SEARCH_HOTKEY = 'Mod+F';

const SearchWithHotkey = (props: SearchProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const shortcutLabel = useHotkeyDisplayLabel(SEARCH_HOTKEY);
  useHotkey(SEARCH_HOTKEY, () => inputRef.current?.focus(), {
    meta: { name: 'Search statement lines' },
  });
  return (
    <SearchInput ref={inputRef} {...props}>
      <InputGroupAddon align="inline-end">
        <Kbd>{shortcutLabel}</Kbd>
      </InputGroupAddon>
    </SearchInput>
  );
};

/** On a phone the box waits behind an icon, and closing it clears it. */
const SearchBehindIcon = ({ search, onSearch }: SearchProps) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Collapsible
      className="contents"
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open) onSearch('');
      }}
    >
      <CollapsibleTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={isOpen ? 'Close search' : 'Search lines'}
          />
        }
      >
        {isOpen ? <X aria-hidden="true" /> : <Search aria-hidden="true" />}
      </CollapsibleTrigger>
      <CollapsibleContent className="basis-full">
        <SearchInput autoFocus search={search} onSearch={onSearch} />
      </CollapsibleContent>
    </Collapsible>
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
  const isMobile = useIsMobile();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const dates = lines ? statementLineDates(lines) : null;

  const SearchLines = isMobile ? SearchBehindIcon : SearchWithHotkey;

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
          title="Couldn't find this import"
          description="Someone in your household may have removed it."
        />
      );
    }
    if (hasFailed) {
      return (
        <LoadError
          label="this import"
          isRetrying={isRetrying}
          onRetry={retry}
        />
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
          <div className="flex min-w-0 items-center gap-1">
            <Text as="h1" variant="h3" className="truncate">
              {draft ? draft.account.name : 'Import'}
            </Text>
            {draft?.fileName ? <SourceFile fileName={draft.fileName} /> : null}
          </div>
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
