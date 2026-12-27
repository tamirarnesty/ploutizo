import { useMemo } from 'react';
import { memberFullLabel } from '@ploutizo/utils';
import { ACCOUNT_TYPE_OPTIONS } from '@/components/accounts/accountTypes';
import { CategoryIcon } from '@/components/categories/CategoryIcon';
import { UserAvatar } from '@/components/members/UserAvatar';
import type { ListStatus } from '@/lib/data-access/listStatus';
import {
  ASSIGNEE_SHAPE_OPTIONS,
  IMPORT_OUTCOME_OPTIONS,
  UNCATEGORIZED_OPTION,
  UNTAGGED_OPTION,
  getSelectionFilter,
} from './transactionFilterConfig';
import { TRANSACTION_TYPE_OPTIONS } from './transactionTypes';
import { parseFilterList } from './transactionSearch';
import type {
  SelectionFilterConfig,
  SelectionFilterField,
} from './transactionFilterConfig';
import type { TransactionSearch } from './transactionSearch';
import type {
  SelectionFilterState,
  TransactionFilterList,
  TransactionFilterOptionGroup,
  TransactionFilterOptions,
  TransactionFilterReferenceData,
  UnloadedTransactionFilterList,
} from './transactionFilterTypes';

const ICON_CLASS = 'size-3.5';

const TYPE_GROUPS: TransactionFilterOptionGroup[] = [
  {
    key: 'type',
    options: TRANSACTION_TYPE_OPTIONS.map(({ icon: Icon, ...option }) => ({
      ...option,
      icon: <Icon className={ICON_CLASS} aria-hidden="true" />,
    })),
  },
];

const IMPORT_OPTIONS = IMPORT_OUTCOME_OPTIONS.map(
  ({ icon: Icon, ...option }) => ({
    ...option,
    icon: <Icon className={ICON_CLASS} aria-hidden="true" />,
  })
);

const unloadedList = (
  label: string,
  { status, onRetry }: TransactionFilterList<unknown>
): UnloadedTransactionFilterList | undefined =>
  status === 'success' ? undefined : { label, status, onRetry };

const buildSelection = (
  config: SelectionFilterConfig,
  values: string[],
  groups: TransactionFilterOptionGroup[],
  status: ListStatus,
  firstListed: string | undefined
): SelectionFilterState => {
  const labels = new Map(
    groups.flatMap((group) =>
      group.options.map((option) => [option.value, option.label] as const)
    )
  );
  const unresolved = {
    pending: 'Loading…',
    error: "Couldn't load",
    retrying: "Couldn't load",
    success: config.missingLabel,
  }[status];
  for (const value of values) {
    if (!labels.has(value)) labels.set(value, unresolved);
  }
  return { values, groups, labels, firstListed };
};

export const useTransactionFilterOptions = (
  search: TransactionSearch,
  { accounts, categories, members, tags }: TransactionFilterReferenceData
): TransactionFilterOptions => {
  const accountGroups = useMemo<TransactionFilterOptionGroup[]>(() => {
    const unloaded = unloadedList('accounts', accounts);
    if (unloaded) return [{ key: 'accounts', options: [], unloaded }];
    return ACCOUNT_TYPE_OPTIONS.map((typeOption) => {
      const Icon = typeOption.icon;
      return {
        key: `account-type-${typeOption.value}`,
        label: typeOption.label,
        options: accounts.items
          .filter((account) => account.type === typeOption.value)
          .map((account) => ({
            value: account.id,
            label: account.name,
            icon: <Icon className={ICON_CLASS} aria-hidden="true" />,
          })),
      };
    }).filter((group) => group.options.length > 0);
  }, [accounts]);

  const assigneeGroups = useMemo<TransactionFilterOptionGroup[]>(
    () => [
      {
        key: 'members',
        label: 'Members',
        unloaded: unloadedList('members', members),
        options: members.items.map((member) => {
          const label = memberFullLabel(member);
          return {
            value: member.id,
            label,
            icon: (
              <UserAvatar
                name={label}
                imageUrl={member.imageUrl}
                size="sm"
                // Menu popups are translucent; the muted fill keeps initials legible.
                className="size-5 bg-muted"
              />
            ),
          };
        }),
      },
      { key: 'sharing', label: 'Sharing', options: ASSIGNEE_SHAPE_OPTIONS },
    ],
    [members]
  );

  const categoryGroups = useMemo<TransactionFilterOptionGroup[]>(
    () => [
      {
        key: 'category',
        unloaded: unloadedList('categories', categories),
        options: [
          UNCATEGORIZED_OPTION,
          ...categories.items.map((category) => ({
            value: category.id,
            label: category.name,
            icon: <CategoryIcon name={category.icon ?? null} size={14} />,
          })),
        ],
      },
    ],
    [categories]
  );

  const tagGroups = useMemo<TransactionFilterOptionGroup[]>(
    () => [
      {
        key: 'tag',
        unloaded: unloadedList('tags', tags),
        options: [
          UNTAGGED_OPTION,
          ...tags.items.map((tag) => ({
            value: tag.id,
            label: tag.name,
            icon: tag.colour ? (
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: tag.colour }}
                aria-hidden="true"
              />
            ) : undefined,
          })),
        ],
      },
    ],
    [tags]
  );

  const selections = useMemo(() => {
    const selectionFor = (
      field: SelectionFilterField,
      groups: TransactionFilterOptionGroup[],
      status: ListStatus,
      firstListed?: string
    ) => {
      const config = getSelectionFilter(field);
      return buildSelection(
        config,
        parseFilterList(search[config.param]),
        groups,
        status,
        firstListed
      );
    };
    return {
      type: selectionFor('type', TYPE_GROUPS, 'success'),
      account: selectionFor(
        'account',
        accountGroups,
        accounts.status,
        accountGroups[0]?.options[0]?.value
      ),
      assignee: selectionFor(
        'assignee',
        assigneeGroups,
        members.status,
        members.items[0]?.id
      ),
      category: selectionFor(
        'category',
        categoryGroups,
        categories.status,
        categories.items[0]?.id
      ),
      tag: selectionFor('tag', tagGroups, tags.status, tags.items[0]?.id),
    };
  }, [
    search,
    accountGroups,
    assigneeGroups,
    categoryGroups,
    tagGroups,
    accounts.status,
    members,
    categories,
    tags,
  ]);

  return {
    selections,
    importOptions: IMPORT_OPTIONS,
    importValue: search.importOutcome,
  };
};
