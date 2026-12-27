import type { OrgMember, SettlementAccountRow } from '@ploutizo/validators';
import type { CardBalanceRowViewModel } from '@/components/dashboard/card-balances/buildCardBalanceViewModels';
import type { PayToward } from '@/components/dashboard/settleFormSchema';

export type CardBalancesSettleClickHandler = (
  account: CardBalanceRowViewModel,
  payToward: PayToward
) => void;

export interface CardBalancesGridProps {
  accounts: SettlementAccountRow[] | undefined;
  members: OrgMember[];
  isLoading: boolean;
  isError: boolean;
  onSettleClick: CardBalancesSettleClickHandler;
  className?: string;
}
