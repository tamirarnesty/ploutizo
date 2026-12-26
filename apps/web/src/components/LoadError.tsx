import { Text } from '@ploutizo/ui/components/text';

export const LoadError = ({ label }: { label: string }) => (
  <Text variant="error">
    Couldn&apos;t load {label}. Check your connection and try again.
  </Text>
);
