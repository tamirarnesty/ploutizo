import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Button } from '@ploutizo/ui/components/button';
import { ItemGroup } from '@ploutizo/ui/components/item';
import { Page } from '@ploutizo/ui/components/page';
import { Text } from '@ploutizo/ui/components/text';
import { useFileUpload } from '@ploutizo/ui/hooks/use-file-upload';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { LoadedArea } from '@/components/LoadedArea';
import { PageHeader } from '@/components/PageHeader';
import { importCardsQueryOptions } from '@/lib/data-access/imports';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import { ImportCardList, ImportCardListSkeleton } from './ImportCardList';
import { StatementDropArea } from './StatementDropArea';
import { StatementFileRow } from './StatementFileRow';

/** Choose a card statement, or go back to an import that is still open. */
export const StatementImportPage = () => {
  const navigate = useNavigate();
  const cardsQuery = useQuery(importCardsQueryOptions);
  const cards = cardsQuery.data;
  // Any file is let in: its row says what's wrong with it, and what to do.
  const [{ files, isDragging }, upload] = useFileUpload({ multiple: true });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);

  const isFirst =
    cards?.every(
      ({ upTo, openImports }) => upTo === null && openImports.length === 0
    ) ?? false;

  const removeFile = (id: string) => {
    upload.removeFile(id);
    // The pressed button goes with its row, and would take the focus with it.
    (files.length > 1 ? headingRef : uploadRef).current?.focus();
  };

  return (
    <Page className="mx-auto w-full max-w-4xl">
      <PageHeader title="Import" />
      <StatementDropArea
        uploadRef={uploadRef}
        isFirst={isFirst}
        isDragging={isDragging}
        upload={upload}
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
              onClick={() => {
                upload.clearFiles();
                uploadRef.current?.focus();
              }}
            >
              Clear all
            </Button>
          ) : null}
        </div>
        <AreaBoundary label="files">
          <ItemGroup>
            {files.map(({ id, file }) =>
              file instanceof File ? (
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
                  onRemove={() => removeFile(id)}
                />
              ) : null
            )}
          </ItemGroup>
        </AreaBoundary>
      </section>

      {isFirst ? null : (
        <section className="flex flex-col gap-3" aria-labelledby="cards">
          <Text as="h2" variant="h3" id="cards">
            Cards
          </Text>
          <AreaBoundary label="cards">
            <LoadedArea
              label="cards"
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
