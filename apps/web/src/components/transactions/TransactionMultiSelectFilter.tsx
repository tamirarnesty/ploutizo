import { Fragment, useRef } from 'react';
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
import { Spinner } from '@ploutizo/ui/components/spinner';
import { ListLoadErrorText } from '@/components/ListLoadError';
import { useRetryInPlace } from '@/components/useRetryInPlace';
import type { ControlRef } from '@/components/useRetryInPlace';
import { isFailedList } from '@/lib/data-access/listStatus';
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
  controlRef,
}: UnloadedTransactionFilterList & { controlRef: ControlRef }) => {
  const { messageRef, retry } = useRetryInPlace<HTMLDivElement>({
    onRetry,
    controlRef,
  });

  return (
    <DropdownMenuItem
      ref={messageRef}
      // An alert's words don't count towards the name of the item around it.
      aria-label={
        isFailedList(status) ? `Couldn't load ${label}. Try again` : undefined
      }
      closeOnClick={false}
      disabled={status === 'pending'}
      // Disabling it would drop the focus of a member who uses a mouse.
      aria-disabled={status !== 'error'}
      onClick={status === 'error' ? retry : undefined}
      className="min-h-7 justify-between"
    >
      {isFailedList(status) ? (
        <>
          <ListLoadErrorText label={label} />
          {status === 'retrying' ? (
            <Spinner className="size-3" />
          ) : (
            <span className="text-xs font-medium">Try again</span>
          )}
        </>
      ) : (
        `Loading ${label}…`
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
  const afterRetryRef = useRef<HTMLDivElement>(null);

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
                  ref={
                    option.value === state.focusAfterRetry
                      ? afterRetryRef
                      : undefined
                  }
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
              {group.unloaded ? (
                <UnloadedListItem
                  {...group.unloaded}
                  controlRef={afterRetryRef}
                />
              ) : null}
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
