import { Fragment, useLayoutEffect, useRef } from 'react';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ploutizo/ui/components/dropdown-menu';
import { Text } from '@ploutizo/ui/components/text';
import { TransactionFilterTrigger } from './TransactionFilterTrigger';
import { summarizeSelection } from './transactionFilterSummary';
import { useOptimisticSelection } from './useOptimisticSelection';
import type { SelectionFilterConfig } from './transactionFilterConfig';
import type {
  SelectionFilterState,
  UnloadedTransactionFilterList,
} from './transactionFilterTypes';

type TransactionMultiSelectFilterProps = {
  filter: SelectionFilterConfig;
  state: SelectionFilterState;
  onChange: (values: string[]) => Promise<void>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const UnloadedListItem = ({
  label,
  status,
  onRetry,
}: UnloadedTransactionFilterList) => {
  const itemRef = useRef<HTMLDivElement>(null);

  // The item goes once the list loads. Focus would go with it, and leave the
  // open menu deaf to the keyboard, so the menu takes it back.
  useLayoutEffect(() => {
    const item = itemRef.current;
    const menu = item?.closest<HTMLElement>('[role=menu]');
    return () => {
      if (item === document.activeElement) menu?.focus();
    };
  }, []);

  return (
    <DropdownMenuItem
      ref={itemRef}
      closeOnClick={false}
      disabled={status === 'pending'}
      onClick={onRetry}
      className="min-h-7 justify-between"
    >
      {status === 'pending' ? (
        `Loading ${label}…`
      ) : (
        <>
          <Text as="span" variant="error">
            Couldn't load {label}
          </Text>{' '}
          <span className="text-xs font-medium">Retry</span>
        </>
      )}
    </DropdownMenuItem>
  );
};

export const TransactionMultiSelectFilter = ({
  filter,
  state,
  onChange,
  open,
  onOpenChange,
}: TransactionMultiSelectFilterProps) => {
  const { selected, commit, toggle } = useOptimisticSelection(
    state.values,
    onChange
  );
  const selectedSet = new Set(selected);

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={
          <TransactionFilterTrigger
            icon={filter.icon}
            label={summarizeSelection(selected, state.labels, filter.allLabel)}
          />
        }
      />
      <DropdownMenuContent align="start" className="w-56">
        {state.groups.map((group, groupIndex) => (
          <Fragment key={group.key}>
            {groupIndex > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuGroup>
              {group.label ? (
                <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
              ) : null}
              {group.options.map((option) => (
                <DropdownMenuCheckboxItem
                  key={option.value}
                  checked={selectedSet.has(option.value)}
                  // Keep the menu open while toggling multiple values.
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={() => toggle(option.value)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {option.icon}
                    <span className="truncate">{option.label}</span>
                  </span>
                </DropdownMenuCheckboxItem>
              ))}
              {group.unloaded ? <UnloadedListItem {...group.unloaded} /> : null}
            </DropdownMenuGroup>
          </Fragment>
        ))}
        {selected.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => commit([])}>
              Clear
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
