import { useCallback, useMemo, useRef } from 'react';
import { RotateCwIcon } from 'lucide-react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@ploutizo/ui/components/command';
import { LoadingButton } from '@ploutizo/ui/components/loading-button';
import { Text } from '@ploutizo/ui/components/text';

import type { ImportDraftSummary } from '@ploutizo/validators';
import type { CommandDefinition } from '@/lib/command/types';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { getCommandGroups } from '@/lib/command/getCommandGroups';
import { useCommandPalette } from '@/lib/command/useCommandPalette';
import { useGetImportDrafts } from '@/lib/data-access/imports';
import { importDraftReviewRoute } from '@/lib/navigation';
import type { RefObject } from 'react';

const EMPTY_IMPORT_DRAFTS: readonly ImportDraftSummary[] = [];

const CommandPaletteContent = ({
  drafts,
  inputRef,
  onRun,
}: {
  drafts: readonly ImportDraftSummary[];
  inputRef: RefObject<HTMLInputElement | null>;
  onRun: (command: CommandDefinition) => void;
}) => {
  const router = useRouter();
  const commandGroups = useMemo(
    () => getCommandGroups(router, drafts),
    [drafts, router]
  );

  return (
    <Command>
      <CommandInput ref={inputRef} placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        {commandGroups.map((group) => (
          <CommandGroup key={group.heading} heading={group.heading}>
            {group.commands.map((command) => {
              const Icon = command.icon;
              return (
                <CommandItem
                  key={command.id}
                  value={command.label}
                  keywords={
                    command.keywords ? [...command.keywords] : undefined
                  }
                  onSelect={() => onRun(command)}
                >
                  <Icon />
                  <span>{command.label}</span>
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
};

/**
 * Below the commands rather than among them, so Enter never runs it in place of
 * a command and a search never hides it.
 */
const DraftsLoadError = ({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => void;
}) => (
  <div className="flex items-center gap-1 border-t px-3 py-1.5">
    <Text as="span" variant="error" role="alert">
      Couldn't load import drafts
    </Text>
    <LoadingButton
      type="button"
      variant="ghost"
      size="xs"
      icon={<RotateCwIcon />}
      loading={isRetrying}
      focusableWhenDisabled
      onClick={onRetry}
    >
      Try again
    </LoadingButton>
  </div>
);

export const CommandPalette = () => {
  const { open, setOpen } = useCommandPalette();
  const navigate = useNavigate();
  const {
    data: drafts,
    isFetchedAfterMount,
    isFetching,
    refetch,
  } = useGetImportDrafts({ enabled: open });
  const inputRef = useRef<HTMLInputElement>(null);

  const loadDraftsAgain = async () => {
    const { data } = await refetch();
    // The button is gone once the drafts load, so its focus goes to the search.
    if (data) inputRef.current?.focus();
  };

  const runCommand = useCallback(
    (command: CommandDefinition) => {
      if (command.type === 'nav') {
        void navigate({ to: command.to });
      } else {
        void navigate(importDraftReviewRoute(command.draftId));
      }
      setOpen(false);
    },
    [navigate, setOpen]
  );

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <AreaBoundary label="commands">
        <CommandPaletteContent
          drafts={drafts ?? EMPTY_IMPORT_DRAFTS}
          inputRef={inputRef}
          onRun={runCommand}
        />
        {!drafts && isFetchedAfterMount ? (
          <DraftsLoadError
            isRetrying={isFetching}
            onRetry={() => void loadDraftsAgain()}
          />
        ) : null}
      </AreaBoundary>
    </CommandDialog>
  );
};
