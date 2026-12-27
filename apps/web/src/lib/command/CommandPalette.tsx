import { useCallback, useMemo } from 'react';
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

import type { ImportDraftSummary } from '@ploutizo/validators';
import type { CommandDefinition } from '@/lib/command/types';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { getCommandGroups } from '@/lib/command/getCommandGroups';
import { useCommandPalette } from '@/lib/command/useCommandPalette';
import { useGetImportDrafts } from '@/lib/data-access/imports';
import { importDraftReviewRoute } from '@/lib/navigation';

const EMPTY_IMPORT_DRAFTS: readonly ImportDraftSummary[] = [];

const CommandPaletteContent = ({
  drafts,
  onRun,
}: {
  drafts: readonly ImportDraftSummary[];
  onRun: (command: CommandDefinition) => void;
}) => {
  const router = useRouter();
  const commandGroups = useMemo(
    () => getCommandGroups(router, drafts),
    [drafts, router]
  );

  return (
    <Command>
      <CommandInput placeholder="Type a command or search..." />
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

export const CommandPalette = () => {
  const { open, setOpen } = useCommandPalette();
  const navigate = useNavigate();
  const draftsQuery = useGetImportDrafts({ enabled: open });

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
          drafts={draftsQuery.data ?? EMPTY_IMPORT_DRAFTS}
          onRun={runCommand}
        />
      </AreaBoundary>
    </CommandDialog>
  );
};
