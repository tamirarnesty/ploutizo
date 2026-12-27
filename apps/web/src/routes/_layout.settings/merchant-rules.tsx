import { createFileRoute } from '@tanstack/react-router';
import { WandSparkles } from 'lucide-react';
import { loadForPage } from '@/lib/data-access/loadForPage';
import { MerchantRulesSettings } from '@/components/settings/MerchantRulesSettings';
import { merchantRulesQueryOptions } from '@/lib/data-access/merchant-rules';

export const Route = createFileRoute('/_layout/settings/merchant-rules')({
  staticData: {
    nav: {
      label: 'Merchant Rules',
      icon: WandSparkles,
      keywords: ['settings', 'merchant', 'rules'],
      group: 'settings',
      sidebar: false,
      order: 2,
    },
  },
  loader: ({ context }) =>
    loadForPage(context.queryClient, merchantRulesQueryOptions),
  component: MerchantRulesSettings,
});
