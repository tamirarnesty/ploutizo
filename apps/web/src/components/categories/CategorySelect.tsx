import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ploutizo/ui/components/select';
import type { Category } from '@ploutizo/validators';
import { ListLoadError } from '@/components/ListLoadError';
import type { ListStatus } from '@/lib/data-access/listStatus';
import type { ReactNode } from 'react';

interface CategorySelectProps {
  categories: Category[];
  status: ListStatus;
  onRetry: () => void;
  value: string;
  onValueChange: (categoryId: string) => void;
  disabled?: boolean;
  id?: string;
  placeholder?: ReactNode;
  triggerClassName?: string;
  ariaLabel?: string;
}

export const CategorySelect = ({
  categories,
  status,
  onRetry,
  value,
  onValueChange,
  disabled = false,
  id,
  placeholder = 'Select category',
  triggerClassName,
  ariaLabel,
}: CategorySelectProps) => {
  if (status === 'error') {
    return <ListLoadError label="categories" onRetry={onRetry} />;
  }

  const isPending = status === 'pending';
  const items = categories.map((category) => ({
    label: category.name,
    value: category.id,
  }));

  return (
    <Select
      items={items}
      value={value}
      disabled={disabled || isPending}
      onValueChange={(next) => {
        if (next) onValueChange(next);
      }}
    >
      <SelectTrigger
        id={id}
        className={triggerClassName}
        aria-label={ariaLabel}
      >
        <SelectValue>
          {(selected: string) =>
            isPending
              ? 'Loading categories…'
              : (items.find((item) => item.value === selected)?.label ??
                placeholder)
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
};
