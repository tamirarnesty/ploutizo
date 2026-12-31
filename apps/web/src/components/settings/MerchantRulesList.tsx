import { Text } from '@ploutizo/ui/components/text';
import type { MerchantRule } from '@ploutizo/validators';
import { LoadedArea } from '@/components/LoadedArea';
import {
  useDeleteMerchantRule,
  useGetMerchantRules,
  useReorderMerchantRules,
} from '@/lib/data-access/merchant-rules';
import { MerchantRuleRow } from './MerchantRuleRow';
import {
  SettingsListSkeleton,
  SortableSettingsList,
} from './SortableSettingsList';

interface MerchantRulesListProps {
  onEdit: (rule: MerchantRule) => void;
}

export const MerchantRulesList = ({ onEdit }: MerchantRulesListProps) => {
  const deleteRule = useDeleteMerchantRule();
  const reorderRules = useReorderMerchantRules();

  return (
    <LoadedArea
      label="merchant rules"
      query={useGetMerchantRules()}
      loading={<SettingsListSkeleton className="h-12" />}
    >
      {(rules) => (
        <SortableSettingsList
          items={rules}
          emptyMessage="No merchant rules"
          header={
            <div className="flex flex-col gap-1">
              <Text variant="caption" className="font-medium">
                Priority order
              </Text>
              <Text variant="caption">
                Rules are applied in order. First match wins. Drag to reorder.
              </Text>
            </div>
          }
          onReorder={(next) => reorderRules.mutate(next.map((r) => r.id))}
          renderRow={(rule) => (
            <MerchantRuleRow
              rule={rule}
              onEdit={() => onEdit(rule)}
              onDelete={() => deleteRule.mutate(rule.id)}
            />
          )}
        />
      )}
    </LoadedArea>
  );
};
