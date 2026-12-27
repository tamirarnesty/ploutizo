import { Button } from '@ploutizo/ui/components/button';
import { Page } from '@ploutizo/ui/components/page';
import type { MerchantRule } from '@ploutizo/validators';
import { LoadError } from '@/components/LoadError';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { PageHeader } from '@/components/PageHeader';
import { hasLoadFailed } from '@/lib/data-access/hasLoadFailed';
import {
  useDeleteMerchantRule,
  useGetMerchantRules,
  useReorderMerchantRules,
} from '@/lib/data-access/merchant-rules';
import { useSettingsEntityDialog } from '@/hooks/useSettingsEntityDialog';
import { MerchantRulesList } from './MerchantRulesList';
import { RuleDialog } from './RuleDialog';

export const MerchantRulesSettings = () => {
  const rulesQuery = useGetMerchantRules();
  const { data: rules = [], isLoading } = rulesQuery;
  const deleteRule = useDeleteMerchantRule();
  const reorderRules = useReorderMerchantRules();
  const dialog = useSettingsEntityDialog<MerchantRule>();

  const handleReorder = (newOrder: MerchantRule[]) => {
    reorderRules.mutate(newOrder.map((r) => r.id));
  };

  return (
    <Page>
      <PageHeader
        actions={
          <Button type="button" onClick={dialog.openCreate}>
            Add rule
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {hasLoadFailed(rulesQuery) ? (
          <LoadError
            label="merchant rules"
            isRetrying={rulesQuery.isFetching}
            onRetry={() => void rulesQuery.refetch()}
          />
        ) : (
          <AreaBoundary label="merchant rules">
            <MerchantRulesList
              isLoading={isLoading}
              rules={rules}
              onReorder={handleReorder}
              onEdit={dialog.openEdit}
              onDelete={(id) => deleteRule.mutate(id)}
            />
          </AreaBoundary>
        )}
      </div>

      <RuleDialog
        open={dialog.open}
        onOpenChange={dialog.onOpenChange}
        rule={dialog.entity}
      />
    </Page>
  );
};
