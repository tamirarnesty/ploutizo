import { useMemo } from 'react';
import { useAppForm } from '@ploutizo/ui/components/form';
import { Button } from '@ploutizo/ui/components/button';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { Text } from '@ploutizo/ui/components/text';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@ploutizo/ui/components/combobox';
import { LoadError } from '@/components/LoadError';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import {
  useArchiveTag,
  useCreateTag,
  useGetTags,
} from '@/lib/data-access/tags';

export const TagsSettingsSection = () => {
  const tagsQuery = useGetTags();
  const { data: tags = [], isLoading } = tagsQuery;
  const archiveTag = useArchiveTag();
  const createTag = useCreateTag();
  const anchor = useComboboxAnchor();

  const form = useAppForm({
    defaultValues: { inputValue: '' },
  });

  const tagNames = useMemo(() => tags.map((t) => t.name), [tags]);

  return (
    <section className="flex flex-col gap-4">
      <Text as="h2" variant="label" className="font-semibold">
        Tags
      </Text>

      {hasLoadFailed(tagsQuery) ? (
        <LoadError
          label="tags"
          isRetrying={tagsQuery.isFetching}
          onRetry={() => void tagsQuery.refetch()}
        />
      ) : isLoading ? (
        <Skeleton className="h-9" />
      ) : (
        <form.Subscribe selector={(s) => s.values.inputValue}>
          {(inputValue) => {
            const trimmedInput = inputValue.trim();
            const canCreate =
              trimmedInput.length > 0 &&
              !tags.some(
                (t) => t.name.toLowerCase() === trimmedInput.toLowerCase()
              );

            const handleCreate = () => {
              if (!canCreate) return;
              createTag.mutate(
                { name: trimmedInput },
                {
                  // Another name may have been typed meanwhile.
                  onSuccess: () =>
                    form.setFieldValue('inputValue', (current) =>
                      current.trim() === trimmedInput ? '' : current
                    ),
                }
              );
            };

            return (
              <div className="flex flex-col gap-2">
                <Combobox
                  multiple
                  items={tagNames}
                  value={tagNames}
                  onValueChange={(newNames) => {
                    const remaining = new Set(newNames);
                    const tagsByName = new Map(
                      tags.map((t) => [t.name, t] as const)
                    );
                    for (const name of tagNames) {
                      if (remaining.has(name)) continue;
                      const tag = tagsByName.get(name);
                      if (tag) archiveTag.mutate(tag.id);
                    }
                  }}
                  inputValue={inputValue}
                  onInputValueChange={(value, { reason }) => {
                    // Closing the list clears the field. Keep a name that isn't
                    // created yet.
                    if (
                      reason === 'input-clear' &&
                      (createTag.isPending || createTag.isError)
                    ) {
                      return;
                    }
                    form.setFieldValue('inputValue', value);
                  }}
                >
                  <ComboboxChips ref={anchor}>
                    <ComboboxValue>
                      {(selectedValue: string[] | null) => (
                        <>
                          {(selectedValue ?? []).map((name) => (
                            <ComboboxChip key={name}>{name}</ComboboxChip>
                          ))}
                          <ComboboxChipsInput
                            autoComplete="off"
                            placeholder={
                              tagNames.length === 0 ? 'Add a tag…' : ''
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && canCreate) {
                                e.preventDefault();
                                handleCreate();
                              }
                            }}
                          />
                        </>
                      )}
                    </ComboboxValue>
                  </ComboboxChips>
                  <ComboboxContent anchor={anchor}>
                    {canCreate ? (
                      <div className="border-b border-border p-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-auto w-full justify-start px-2 py-1.5 font-normal"
                          onClick={handleCreate}
                          disabled={createTag.isPending}
                        >
                          Create "{trimmedInput}"
                        </Button>
                      </div>
                    ) : null}
                    <ComboboxList>
                      {(item: string) => (
                        <ComboboxItem key={item} value={item}>
                          {item}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                    <ComboboxEmpty>
                      {trimmedInput.length === 0
                        ? 'Type to create a tag'
                        : 'Tag already exists'}
                    </ComboboxEmpty>
                  </ComboboxContent>
                </Combobox>
              </div>
            );
          }}
        </form.Subscribe>
      )}
    </section>
  );
};
