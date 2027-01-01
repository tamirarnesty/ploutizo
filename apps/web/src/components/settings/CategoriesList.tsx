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
  onEdit: (category: Category) => void;
}

export const CategoriesList = ({ onEdit }: CategoriesListProps) => {
  const archiveCategory = useArchiveCategory();
  const reorderCategories = useReorderCategories();

  return (
    <LoadedArea
      label="categories"
      query={useGetCategories()}
      loading={<SettingsListSkeleton className="h-10" />}
    >
      {(categories) => (
        <SortableSettingsList
          items={categories}
          emptyMessage="No categories found."
          header={<Text variant="caption">Drag to reorder categories.</Text>}
          onReorder={(next) => reorderCategories.mutate(next.map((c) => c.id))}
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
  );
};
