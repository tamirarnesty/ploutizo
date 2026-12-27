/** @vitest-environment jsdom */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { type ReactElement } from 'react';
import {
  Combobox,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxInput,
} from '@/components/combobox';
import { DatePicker } from '@/components/date-picker';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/field';
import { Input } from '@/components/input';
import {
  InputGroup,
  InputGroupInput,
  InputGroupTextarea,
} from '@/components/input-group';
import { Select, SelectTrigger, SelectValue } from '@/components/select';
import { Textarea } from '@/components/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/toggle-group';

const MESSAGE = 'Say what to do.';
const HELP = 'Some help.';

const inField = (
  control: ReactElement,
  { error, help }: { error?: string; help?: string } = {}
) => (
  <Field data-invalid={error !== undefined || undefined}>
    <FieldLabel htmlFor="control">Label</FieldLabel>
    {control}
    {help ? <FieldDescription>{help}</FieldDescription> : null}
    <FieldError errors={[error]} />
  </Field>
);

const CONTROLS: { kind: string; role: string; control: ReactElement }[] = [
  { kind: 'an input', role: 'textbox', control: <Input id="control" /> },
  { kind: 'a textarea', role: 'textbox', control: <Textarea id="control" /> },
  {
    kind: 'an input in a group',
    role: 'textbox',
    control: (
      <InputGroup>
        <InputGroupInput id="control" />
      </InputGroup>
    ),
  },
  {
    kind: 'a textarea in a group',
    role: 'textbox',
    control: (
      <InputGroup>
        <InputGroupTextarea id="control" />
      </InputGroup>
    ),
  },
  {
    kind: 'a select',
    role: 'combobox',
    control: (
      <Select>
        <SelectTrigger id="control">
          <SelectValue />
        </SelectTrigger>
      </Select>
    ),
  },
  {
    kind: 'a date picker',
    role: 'button',
    control: <DatePicker id="control" onChange={() => {}} />,
  },
  {
    kind: 'a combobox',
    role: 'combobox',
    control: (
      <Combobox items={[]}>
        <ComboboxInput id="control" showTrigger={false} />
      </Combobox>
    ),
  },
  {
    kind: 'a combobox with chips',
    role: 'combobox',
    control: (
      <Combobox items={[]} multiple>
        <ComboboxChips>
          <ComboboxChipsInput id="control" />
        </ComboboxChips>
      </Combobox>
    ),
  },
];

describe('a message in a field', () => {
  it.each(CONTROLS)(
    'describes $kind until the error clears',
    ({ role, control }) => {
      const find = (description?: string | RegExp) =>
        screen.queryByRole(role, { name: 'Label', description });
      const { rerender } = render(inField(control));
      expect(find()?.getAttribute('aria-describedby')).toBeNull();
      expect(find()?.getAttribute('aria-invalid')).not.toBe('true');

      rerender(inField(control, { error: MESSAGE }));
      expect(find(MESSAGE)?.getAttribute('aria-invalid')).toBe('true');

      rerender(inField(control));
      expect(find()?.getAttribute('aria-describedby')).toBeNull();
      expect(find()?.getAttribute('aria-invalid')).not.toBe('true');
    }
  );

  it('describes a toggle group, which cannot be marked invalid', () => {
    const group = (
      <ToggleGroup aria-label="Owners">
        <ToggleGroupItem value="ada">Ada</ToggleGroupItem>
      </ToggleGroup>
    );
    const { rerender } = render(inField(group, { error: MESSAGE }));
    const owners = screen.getByRole('group', {
      name: 'Owners',
      description: MESSAGE,
    });
    expect(owners.getAttribute('aria-invalid')).toBeNull();

    rerender(inField(group));
    expect(owners.getAttribute('aria-describedby')).toBeNull();
  });

  it("adds to the field's help text and to the control's own description", () => {
    const control = (
      <>
        <Input id="control" aria-describedby="own" />
        <p id="own">Own.</p>
      </>
    );
    const { rerender } = render(
      inField(control, { help: HELP, error: MESSAGE })
    );
    screen.getByRole('textbox', {
      name: 'Label',
      description: `Own. ${HELP} ${MESSAGE}`,
    });

    rerender(inField(control, { help: HELP }));
    screen.getByRole('textbox', {
      name: 'Label',
      description: `Own. ${HELP}`,
    });
  });

  it('is read after the date that a labelled date picker shows', () => {
    render(
      inField(
        <DatePicker id="control" value="2026-07-02" onChange={() => {}} />,
        { error: MESSAGE }
      )
    );
    screen.getByRole('button', {
      name: 'Label',
      description: `Jul 2, 2026 ${MESSAGE}`,
    });
  });
});
