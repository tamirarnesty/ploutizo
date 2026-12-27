'use client';

import { useId, useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { useFieldControl } from '@ploutizo/ui/hooks/use-field-control';
import {
  type DatePickerDisabledDates,
  toCalendarDisabled,
} from './date-picker-disabled';
import { Button } from '@/components/button';
import { Calendar } from '@/components/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/popover';
import { cn } from '@/lib/utils';

export type DatePickerProps = {
  /** ISO date string (`yyyy-MM-dd`). */
  value?: string;
  onChange: (isoDate: string) => void;
  onBlur?: () => void;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Disables individual calendar days; does not disable the trigger. */
  disabledDates?: DatePickerDisabledDates;
  className?: string;
  'aria-label'?: string;
};

/**
 * Single-date picker built from Popover + Calendar (shadcn date-picker pattern).
 * Form state uses ISO `yyyy-MM-dd` strings; the trigger shows a localized label.
 */
export const DatePicker = ({
  value,
  onChange,
  onBlur,
  id,
  placeholder = 'Pick a date',
  disabled,
  disabledDates,
  className,
  'aria-label': ariaLabel,
}: DatePickerProps) => {
  const [open, setOpen] = useState(false);
  const parsedDate = value ? parseISO(value) : undefined;
  const selectedDate =
    parsedDate && isValid(parsedDate) ? parsedDate : undefined;
  // A label replaces the button's own text, so the date is read as a description.
  const valueId = useId();
  const fieldControl = useFieldControl({
    'aria-describedby': selectedDate ? valueId : undefined,
  });
  const calendarDisabled = toCalendarDisabled(disabledDates);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            id={id}
            variant="outline"
            type="button"
            aria-label={ariaLabel}
            disabled={disabled}
            className={cn(
              'w-full justify-start text-left font-normal',
              !selectedDate && 'text-muted-foreground',
              className
            )}
            onBlur={onBlur}
            {...fieldControl}
          />
        }
      >
        <CalendarIcon className="mr-2 size-4" aria-hidden="true" />
        <span id={valueId}>
          {selectedDate ? format(selectedDate, 'MMM d, yyyy') : placeholder}
        </span>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          defaultMonth={selectedDate}
          disabled={calendarDisabled}
          onSelect={(date) => {
            if (!date) {
              onChange('');
              setOpen(false);
              return;
            }
            const isoDate = format(date, 'yyyy-MM-dd');
            if (disabledDates?.after && isoDate > disabledDates.after) return;
            onChange(isoDate);
            setOpen(false);
          }}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
};
