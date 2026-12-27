import { Button } from '@ploutizo/ui/components/button';
import { Page } from '@ploutizo/ui/components/page';
import { Text } from '@ploutizo/ui/components/text';
import type { Category } from '@ploutizo/validators';
import { LoadError } from '@/components/LoadError';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import {
  useArchiveCategory,
  useGetCategories,
  useReorderCategories,
} from '@/lib/data-access/categories';
import { useSettingsEntityDialog } from '@/hooks/useSettingsEntityDialog';
import { CategoriesList } from './CategoriesList';
import { CategoryDialog } from './CategoryDialog';
import { TagsSettingsSection } from './TagsSettingsSection';

export const CategoriesSettings = () => {
  const categoriesQuery = useGetCategories();
  const { data: categories = [], isLoading: catLoading } = categoriesQuery;
  const archiveCategory = useArchiveCategory();
  const reorderCategories = useReorderCategories();
  const dialog = useSettingsEntityDialog<Category>();

  const handleReorder = (newOrder: Category[]) => {
    reorderCategories.mutate(newOrder.map((c) => c.id));
  };

  return (
    <Page>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <Text as="h2" variant="label" className="font-semibold">
              Categories
            </Text>
            <Button
              type="button"
              size="sm"
              disabled={catLoading}
              onClick={dialog.openCreate}
            >
              Add category
            </Button>
          </div>

          {hasLoadFailed(categoriesQuery) ? (
            <LoadError
              label="categories"
              isRetrying={categoriesQuery.isFetching}
              onRetry={() => void categoriesQuery.refetch()}
            />
          ) : (
            <AreaBoundary label="categories">
              <CategoriesList
                isLoading={catLoading}
                categories={categories}
                onReorder={handleReorder}
                onEdit={dialog.openEdit}
                onArchive={(id) => archiveCategory.mutate(id)}
              />
            </AreaBoundary>
          )}
        </section>

        <AreaBoundary label="tags">
          <TagsSettingsSection />
        </AreaBoundary>
      </div>

      <CategoryDialog
        open={dialog.open}
        onOpenChange={dialog.onOpenChange}
        category={dialog.entity}
      />
    </Page>
  );
};
