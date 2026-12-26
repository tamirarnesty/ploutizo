import { createFileRoute } from '@tanstack/react-router';
import { Tags } from 'lucide-react';
import { loadForPage } from '@/lib/data-access/loadForPage';
import { CategoriesSettings } from '@/components/settings/CategoriesSettings';
import { categoriesQueryOptions } from '@/lib/data-access/categories';
import { tagsQueryOptions } from '@/lib/data-access/tags';

export const Route = createFileRoute('/_layout/settings/categories')({
  staticData: {
    nav: {
      label: 'Categories & Tags',
      icon: Tags,
      keywords: ['settings', 'categories', 'tags'],
      group: 'settings',
      sidebar: false,
      order: 1,
    },
  },
  loader: ({ context }) =>
    Promise.all([
      loadForPage(context.queryClient, categoriesQueryOptions),
      loadForPage(context.queryClient, tagsQueryOptions),
    ]),
  component: CategoriesSettings,
});
