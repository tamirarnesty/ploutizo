import type { ImportRequirementFailure } from '@ploutizo/types';
import { showFailureToast } from '@/lib/showFailureToast';
import { summarizeImportRequirementIssues } from '@/lib/data-access/imports/importRequirementIssues';

export const presentImportRequirementIssues = (
  failures: readonly ImportRequirementFailure[]
) => {
  if (failures.length === 0) return;
  showFailureToast(summarizeImportRequirementIssues(failures));
};
