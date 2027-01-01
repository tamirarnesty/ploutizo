import { Button } from '@ploutizo/ui/components/button';
import { Text } from '@ploutizo/ui/components/text';
import type { Category } from '@ploutizo/validators';
import { LoadedArea } from '@/components/LoadedArea';
import {
  useArchiveCategory,
  useGetCategories,
  useReorderCategories,
} from '@/lib/data-access/categories';
import { CategoryRow } from './CategoryRow';
import {
  SettingsListSkeleton,
  SortableSettingsList,
} from './SortableSettingsList';

interface CategoriesListProps {
  onAdd: () => void;
  onEdit: (category: Category) => void;
}

export const CategoriesList = ({ onAdd, onEdit }: CategoriesListProps) => {
  const categoriesQuery = useGetCategories();
  const archiveCategory = useArchiveCategory();
  const reorderCategories = useReorderCategories();

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Text as="h2" variant="label" className="font-semibold">
          Categories
        </Text>
        <Button
          type="button"
          size="sm"
          disabled={categoriesQuery.isLoading}
          onClick={onAdd}
        >
          Add category
        </Button>
      </div>
      <LoadedArea
        label="categories"
        query={categoriesQuery}
        loading={<SettingsListSkeleton className="h-10" />}
      >
        {(categories) => (
          <SortableSettingsList
            items={categories}
            emptyMessage="No categories found."
            header={<Text variant="caption">Drag to reorder categories.</Text>}
            onReorder={(next) =>
              reorderCategories.mutate(next.map((c) => c.id))
            }
            renderRow={(category) => (
              <CategoryRow
                category={category}
                onEdit={() => onEdit(category)}
                onArchive={() => archiveCategory.mutate(category.id)}
              />
            )}
          />
        )}
      </LoadedArea>
    </section>
  );
};
