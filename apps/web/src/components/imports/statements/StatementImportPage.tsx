import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Button } from '@ploutizo/ui/components/button';
import { ItemGroup } from '@ploutizo/ui/components/item';
import { Page } from '@ploutizo/ui/components/page';
import { Text } from '@ploutizo/ui/components/text';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { LoadedArea } from '@/components/LoadedArea';
import { PageHeader } from '@/components/PageHeader';
import { importCardsQueryOptions } from '@/lib/data-access/imports';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import { ImportCardList, ImportCardListSkeleton } from './ImportCardList';
import { StatementDropArea } from './StatementDropArea';
import { StatementFileRow } from './StatementFileRow';

type ChosenFile = { id: number; file: File };

/** Choose a card statement, or go back to an import that is still open. */
export const StatementImportPage = () => {
  const navigate = useNavigate();
  const cardsQuery = useQuery(importCardsQueryOptions);
  const cards = cardsQuery.data;
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const nextId = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);

  const isFirst =
    cards?.every(
      ({ upTo, openImports }) => upTo === null && openImports.length === 0
    ) ?? false;

  const addFiles = (added: File[]) => {
    setFiles((current) => [
      ...added.map((file) => ({ id: nextId.current++, file })),
      ...current,
    ]);
  };
  const keepFiles = (keep: (file: ChosenFile) => boolean) => {
    const kept = files.filter(keep);
    setFiles(kept);
    // The pressed button goes with its row, and would take the focus with it.
    (kept.length > 0 ? headingRef : uploadRef).current?.focus();
  };

  return (
    <Page className="mx-auto w-full max-w-4xl">
      <PageHeader title="Import" />
      <StatementDropArea
        uploadRef={uploadRef}
        isFirst={isFirst}
        onFiles={addFiles}
      />

      <section
        className="flex flex-col gap-3"
        aria-labelledby="statement-files"
        hidden={files.length === 0}
      >
        <div className="flex items-center justify-between">
          <Text
            as="h2"
            variant="h3"
            id="statement-files"
            ref={headingRef}
            tabIndex={-1}
          >
            Files
          </Text>
          {files.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              className="max-md:h-11"
              onClick={() => keepFiles(() => false)}
            >
              Clear all
            </Button>
          ) : null}
        </div>
        <AreaBoundary label="your files">
          <ItemGroup>
            {files.map(({ id, file }) => (
              <StatementFileRow
                key={id}
                file={file}
                cards={cards}
                onOpened={(importId) =>
                  void navigate({
                    to: '/new-import/$importId',
                    params: { importId },
                  })
                }
                onRemove={() => keepFiles((chosen) => chosen.id !== id)}
              />
            ))}
          </ItemGroup>
        </AreaBoundary>
      </section>

      {isFirst ? null : (
        <section className="flex flex-col gap-3" aria-labelledby="cards">
          <Text as="h2" variant="h3" id="cards">
            Cards
          </Text>
          <AreaBoundary label="your cards">
            <LoadedArea
              label="your cards"
              query={cardsQuery}
              loading={<ImportCardListSkeleton />}
            >
              {(loaded) => <ImportCardList cards={loaded} />}
            </LoadedArea>
          </AreaBoundary>
          {hasLoadFailed(cardsQuery) ? (
            <Text variant="body-sm" className="text-muted-foreground">
              You can still upload files.
            </Text>
          ) : null}
        </section>
      )}
    </Page>
  );
};
