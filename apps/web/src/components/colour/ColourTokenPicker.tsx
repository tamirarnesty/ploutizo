import { COLOUR_SHADE_VALUES, COLOUR_SWATCHES } from '@ploutizo/types';
import { GridPicker } from '@ploutizo/ui/components/grid-picker';
import { Text } from '@ploutizo/ui/components/text';
import type { GridPickerRow } from '@ploutizo/ui/components/grid-picker';
import type { ColourToken } from '@ploutizo/types';
import { ColourTokenDot } from './ColourTokenDot';

const NAME_BY_TOKEN = Object.fromEntries(
  COLOUR_SWATCHES.map((swatch) => [swatch.token, swatch.name])
) as Record<ColourToken, string>;

/**
 * One row per hue, with each shade in its own column. Matches display names, so
 * "red", "300" and "red 300" (or "red-300") all narrow the grid.
 */
const getHueRows = (search: string): GridPickerRow<ColourToken>[] => {
  const query = search
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, ' ');
  const rows = new Map<string, (ColourToken | null)[]>();
  for (const { name, shade, token } of COLOUR_SWATCHES) {
    if (!name.toLowerCase().includes(query)) continue;
    const label = name.split(' ')[0];
    const options =
      rows.get(label) ??
      COLOUR_SHADE_VALUES.map((): ColourToken | null => null);
    options[COLOUR_SHADE_VALUES.indexOf(shade)] = token;
    rows.set(label, options);
  }
  return Array.from(rows, ([label, options]) => ({ label, options }));
};

const getColourName = (token: ColourToken) => NAME_BY_TOKEN[token];

const renderSwatch = (token: ColourToken) => (
  <ColourTokenDot token={token} className="size-5 rounded-sm" />
);

interface ColourTokenPickerProps {
  value: ColourToken;
  onChange: (colour: ColourToken) => void;
}

export const ColourTokenPicker = ({
  value,
  onChange,
}: ColourTokenPickerProps) => (
  <GridPicker
    value={value}
    onValueChange={onChange}
    getRows={getHueRows}
    columns={COLOUR_SHADE_VALUES.length}
    getOptionLabel={getColourName}
    renderOption={renderSwatch}
    label="Category colour"
    triggerLabel={`Category colour: ${getColourName(value)}`}
    searchLabel="Search colours"
    getEmptyMessage={(search) => `No colours match "${search}".`}
    className="max-h-60"
  >
    <ColourTokenDot token={value} />
    <Text as="span" variant="caption">
      {getColourName(value)}
    </Text>
  </GridPicker>
);
