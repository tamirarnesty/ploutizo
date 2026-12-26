// Per-type badge className map (per UI-SPEC.md)
export const typeBadgeClassName: Record<string, string> = {
  expense: '',
  income:
    'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  transfer: '',
  settlement:
    'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  refund:
    'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  contribution:
    'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
};
