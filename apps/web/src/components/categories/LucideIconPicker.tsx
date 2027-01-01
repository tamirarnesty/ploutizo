import { iconNames } from 'lucide-react/dynamic';
import { GridPicker } from '@ploutizo/ui/components/grid-picker';
import { Text } from '@ploutizo/ui/components/text';
import { CategoryIcon } from '@/components/categories/CategoryIcon';
import {
  filterLucideKebabIconNames,
  kebabToPascal,
} from '@/components/categories/lucideIconNames';
import type { IconName } from 'lucide-react/dynamic';

const GRID_COLUMNS = 6;

const getIconRows = (search: string) => {
  const names = filterLucideKebabIconNames(search);
  return Array.from(
    { length: Math.ceil(names.length / GRID_COLUMNS) },
    (_, row) => ({
      options: names.slice(row * GRID_COLUMNS, (row + 1) * GRID_COLUMNS),
    })
  );
};

const renderIcon = (name: IconName) => (
  <CategoryIcon name={kebabToPascal(name)} size={18} />
);

interface LucideIconPickerProps {
  value: string | null;
  onChange: (iconName: string) => void;
}

export const LucideIconPicker = ({
  value,
  onChange,
}: LucideIconPickerProps) => (
  <GridPicker
    value={iconNames.find((name) => kebabToPascal(name) === value) ?? null}
    onValueChange={(name) => onChange(kebabToPascal(name))}
    getRows={getIconRows}
    columns={GRID_COLUMNS}
    getOptionLabel={kebabToPascal}
    renderOption={renderIcon}
    label="Category icon"
    triggerLabel={value ?? 'Select icon'}
    searchLabel="Search icons"
    getEmptyMessage={(search) => `No icons match "${search}".`}
    className="max-h-48"
  >
    {value ? (
      <>
        <CategoryIcon name={value} size={16} />
        <Text as="span" variant="caption">
          {value}
        </Text>
      </>
    ) : (
      <Text as="span" variant="body-sm" className="text-muted-foreground">
        Select icon
      </Text>
    )}
  </GridPicker>
);
