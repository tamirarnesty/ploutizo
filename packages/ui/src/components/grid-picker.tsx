import { memo, useMemo, useState } from 'react';
import { Combobox as ComboboxPrimitive } from '@base-ui/react';
import { useVirtualizer } from '@tanstack/react-virtual';

import { cn } from '@/lib/utils';
import { Button } from '@/components/button';
import { buttonVariants } from '@/components/button-variants';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxRow,
} from '@/components/combobox';
import { Text } from '@/components/text';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/tooltip';

const ROW_HEIGHT = 32;
// A grid this short is drawn whole, so screen readers can browse all of it.
const MAX_UNVIRTUALIZED_ROWS = 18;

type GridPickerRow<TOption extends string> = {
  label?: string;
  /** One entry per column, in order. `null` leaves a column empty. */
  options: readonly (TOption | null)[];
};

type GridPickerProps<TOption extends string> = {
  value: TOption | null;
  onValueChange: (value: TOption) => void;
  /** The rows that match the search, or all of them when it is empty. Options are unique. */
  getRows: (search: string) => GridPickerRow<TOption>[];
  columns: number;
  /** An option's name, for its tooltip and for screen readers. Define it and `renderOption` outside the component. */
  getOptionLabel: (option: TOption) => string;
  renderOption: (option: TOption) => React.ReactNode;
  /** Names the grid. */
  label: string;
  /** Names the trigger, including the current value. */
  triggerLabel: string;
  searchLabel: string;
  getEmptyMessage: (search: string) => string;
  /** Sets the height of the grid, such as `max-h-48`. */
  className?: string;
  /** What the trigger shows. */
  children: React.ReactNode;
};

type GridPickerOptionProps<TOption extends string> = Pick<
  GridPickerProps<TOption>,
  'getOptionLabel' | 'renderOption'
> & {
  option: TOption;
  index: number;
  column: number;
  isNamed: boolean;
  onName: (option: TOption) => void;
};

function GridPickerOptionInner<TOption extends string>({
  option,
  index,
  column,
  isNamed,
  onName,
  getOptionLabel,
  renderOption,
}: GridPickerOptionProps<TOption>) {
  const label = getOptionLabel(option);
  return (
    <Tooltip open={isNamed}>
      <ComboboxPrimitive.Item
        data-slot="grid-picker-option"
        value={option}
        index={index}
        aria-label={label}
        // Pointing at an option that is already highlighted doesn't highlight it again.
        onMouseMove={() => onName(option)}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          // No fade, or the highlight can't be seen while an arrow key is held.
          'transition-none aria-selected:bg-primary/10 aria-selected:ring-2 aria-selected:ring-primary data-highlighted:border-ring data-highlighted:bg-muted'
        )}
        style={{ gridColumnStart: column }}
        render={<TooltipTrigger render={<div />} />}
      >
        {renderOption(option)}
      </ComboboxPrimitive.Item>
      {/* Unmounted at once: fading out would leave a trail of names behind a held arrow key. */}
      {isNamed ? <TooltipContent>{label}</TooltipContent> : null}
    </Tooltip>
  );
}

// Moving the highlight redraws the grid on every key press; only the options it
// leaves and enters change.
const GridPickerOption = memo(
  GridPickerOptionInner
) as typeof GridPickerOptionInner;

/** A button that opens a searchable grid of options, such as icons or colours. */
function GridPicker<TOption extends string>({
  value,
  onValueChange,
  getRows,
  columns,
  getOptionLabel,
  renderOption,
  label,
  triggerLabel,
  searchLabel,
  getEmptyMessage,
  className,
  children,
}: GridPickerProps<TOption>) {
  const [search, setSearch] = useState('');
  const [namedOption, setNamedOption] = useState<TOption | null>(null);
  const [listElement, setListElement] = useState<HTMLDivElement | null>(null);

  const rows = useMemo(() => getRows(search), [getRows, search]);
  const options = useMemo(
    () => rows.flatMap((row) => row.options.filter((option) => option != null)),
    [rows]
  );
  const hasRowLabels = rows.some((row) => row.label);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => listElement,
    estimateSize: () => ROW_HEIGHT,
    overscan: rows.length > MAX_UNVIRTUALIZED_ROWS ? 3 : rows.length,
  });

  return (
    <Combobox
      grid
      virtualized
      autoHighlight
      items={options}
      filter={null}
      // Options with the same name are the same choice, such as an icon Lucide lists twice.
      isItemEqualToValue={(option, selected) =>
        getOptionLabel(option) === getOptionLabel(selected)
      }
      value={value}
      onValueChange={(option, { reason }) => {
        // Typing on the closed trigger would otherwise change the value too.
        if (option != null && reason === 'item-press') onValueChange(option);
      }}
      inputValue={search}
      onInputValueChange={(nextSearch) => {
        setSearch(nextSearch);
        virtualizer.scrollToOffset(0);
      }}
      onItemHighlighted={(option, { reason }) => {
        // Opening and typing highlight an option too. Only name one the person moved to.
        setNamedOption(reason === 'none' ? null : (option ?? null));
        if (option == null || reason === 'pointer') return;
        // The next row may not be mounted yet, so Base UI can't scroll to it.
        virtualizer.scrollToIndex(
          rows.findIndex((row) => row.options.includes(option))
        );
      }}
    >
      <ComboboxPrimitive.Trigger
        data-slot="grid-picker-trigger"
        aria-label={triggerLabel}
        render={<Button variant="outline" className="gap-2" />}
      >
        {children}
      </ComboboxPrimitive.Trigger>
      <ComboboxContent
        sideOffset={4}
        className="flex w-72 min-w-0 flex-col bg-popover p-3 *:data-[slot=input-group]:m-0 *:data-[slot=input-group]:border-input *:data-[slot=input-group]:bg-transparent"
      >
        <ComboboxInput
          showTrigger={false}
          aria-label={searchLabel}
          placeholder={`${searchLabel}…`}
        />
        <ComboboxEmpty className="mt-4.5 text-xs">
          {getEmptyMessage(search)}
        </ComboboxEmpty>
        <ComboboxPrimitive.List
          data-slot="grid-picker-list"
          ref={setListElement}
          aria-label={label}
          aria-rowcount={rows.length}
          className={cn(
            // The padding leaves room for the selected option's ring, also when scrolled to.
            '-mx-0.5 mt-4.5 scroll-py-0.5 overflow-y-auto overscroll-contain px-0.5 data-empty:mt-0',
            className
          )}
        >
          <div
            className="relative"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map(({ index, start }) => {
              const row = rows[index];
              return (
                <ComboboxRow
                  key={index}
                  aria-label={row.label}
                  aria-rowindex={index + 1}
                  className="absolute inset-x-0 top-0 grid items-center gap-1"
                  style={{
                    height: ROW_HEIGHT,
                    transform: `translateY(${start}px)`,
                    gridTemplateColumns: `${hasRowLabels ? '4rem ' : ''}repeat(${columns}, minmax(0, 1fr))`,
                  }}
                >
                  {row.label ? (
                    <Text as="span" variant="caption" role="rowheader">
                      {row.label}
                    </Text>
                  ) : null}
                  {row.options.map((option, column) =>
                    option == null ? null : (
                      <GridPickerOption
                        key={option}
                        option={option}
                        index={options.indexOf(option)}
                        column={column + (hasRowLabels ? 2 : 1)}
                        isNamed={namedOption === option}
                        onName={setNamedOption}
                        getOptionLabel={getOptionLabel}
                        renderOption={renderOption}
                      />
                    )
                  )}
                </ComboboxRow>
              );
            })}
          </div>
        </ComboboxPrimitive.List>
      </ComboboxContent>
    </Combobox>
  );
}

export { GridPicker, type GridPickerRow };
