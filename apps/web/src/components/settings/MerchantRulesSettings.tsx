import { Button } from '@ploutizo/ui/components/button';
import { Page } from '@ploutizo/ui/components/page';
import type { MerchantRule } from '@ploutizo/validators';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { PageHeader } from '@/components/PageHeader';
import { useSettingsEntityDialog } from '@/hooks/useSettingsEntityDialog';
import { MerchantRulesList } from './MerchantRulesList';
import { RuleDialog } from './RuleDialog';

export const MerchantRulesSettings = () => {
  const dialog = useSettingsEntityDialog<MerchantRule>();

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
        <AreaBoundary label="merchant rules">
          <MerchantRulesList onEdit={dialog.openEdit} />
        </AreaBoundary>
      </div>
      <RuleDialog
        open={dialog.open}
        onOpenChange={dialog.onOpenChange}
        rule={dialog.entity}
      />
    </Page>
  );
};
