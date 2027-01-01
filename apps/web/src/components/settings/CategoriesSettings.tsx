import { Page } from '@ploutizo/ui/components/page';
import type { Category } from '@ploutizo/validators';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { useSettingsEntityDialog } from '@/hooks/useSettingsEntityDialog';
import { CategoriesList } from './CategoriesList';
import { CategoryDialog } from './CategoryDialog';
import { TagsSettingsSection } from './TagsSettingsSection';

export const CategoriesSettings = () => {
  const dialog = useSettingsEntityDialog<Category>();

  return (
    <Page>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AreaBoundary label="categories">
          <CategoriesList onAdd={dialog.openCreate} onEdit={dialog.openEdit} />
        </AreaBoundary>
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
