import { Button } from '@ploutizo/ui/components/button';
import { Page } from '@ploutizo/ui/components/page';
import type { MerchantRule } from '@ploutizo/validators';
import { LoadError } from '@/components/LoadError';
import { AreaBoundary } from '@/components/error-boundary/AreaBoundary';
import { PageHeader } from '@/components/PageHeader';
import { useSettingsEntityDialog } from '@/hooks/useSettingsEntityDialog';
import { MerchantRulesList } from './MerchantRulesList';
import { RuleDialog } from './RuleDialog';
import type { MerchantRulesModel } from './MerchantRulesSettings.model';

interface RulesAreaProps {
  model: MerchantRulesModel;
  onEdit: (rule: MerchantRule) => void;
}

const RulesArea = ({ model, onEdit }: RulesAreaProps) => {
  if (model.status === 'failed') {
    return (
      <LoadError
        label="merchant rules"
        isRetrying={model.isRetrying}
        onRetry={model.retry}
      />
    );
  }

  const list =
    model.status === 'loading'
      ? { isLoading: true, rules: [], onReorder: () => {}, onDelete: () => {} }
      : {
          isLoading: false,
          rules: model.rules,
          onReorder: model.reorder,
          onDelete: model.remove,
        };

  return (
    <AreaBoundary label="merchant rules">
      <MerchantRulesList {...list} onEdit={onEdit} />
    </AreaBoundary>
  );
};

interface MerchantRulesSettingsViewProps {
  model: MerchantRulesModel;
}

export const MerchantRulesSettingsView = ({
  model,
}: MerchantRulesSettingsViewProps) => {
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
        <RulesArea model={model} onEdit={dialog.openEdit} />
      </div>

      <RuleDialog
        open={dialog.open}
        onOpenChange={dialog.onOpenChange}
        rule={dialog.entity}
      />
    </Page>
  );
};
