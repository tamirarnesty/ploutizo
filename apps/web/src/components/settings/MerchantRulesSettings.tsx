import { useMerchantRulesModel } from './MerchantRulesSettings.model';
import { MerchantRulesSettingsView } from './MerchantRulesSettings.view';

export const MerchantRulesSettings = () => (
  <MerchantRulesSettingsView model={useMerchantRulesModel()} />
);
