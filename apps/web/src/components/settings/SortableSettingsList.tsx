import { Sortable, SortableItem } from '@ploutizo/ui/components/reui/sortable';
import { Skeleton } from '@ploutizo/ui/components/skeleton';
import { Text } from '@ploutizo/ui/components/text';
import type { ReactNode } from 'react';

export const SettingsListSkeleton = ({ className }: { className: string }) => (
  <div className="flex flex-col gap-2">
    {Array.from({ length: 5 }).map((_, i) => (
      <Skeleton key={i} className={className} />
    ))}
  </div>
);

interface SortableSettingsListProps<T extends { id: string }> {
  items: T[];
  emptyMessage: string;
  header?: ReactNode;
  onReorder: (items: T[]) => void;
  renderRow: (item: T) => ReactNode;
}

export const SortableSettingsList = <T extends { id: string }>({
  items,
  emptyMessage,
  header,
  onReorder,
  renderRow,
}: SortableSettingsListProps<T>) => {
  if (items.length === 0) {
    return (
      <Text variant="body-sm" className="text-muted-foreground">
        {emptyMessage}
      </Text>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {header}
      <Sortable
        value={items}
        onValueChange={onReorder}
        getItemValue={(item) => item.id}
        strategy="vertical"
        className="flex flex-col gap-2"
      >
        {items.map((item) => (
          <SortableItem key={item.id} value={item.id}>
            {renderRow(item)}
          </SortableItem>
        ))}
      </Sortable>
    </div>
  );
};
