import { Text } from '@ploutizo/ui/components/text';

/** Renders `submitError` from `useEntityForm`, if any, and announces it. */
export const FormSubmitError = ({ message }: { message?: string }) =>
  message ? (
    <Text variant="error" role="alert">
      {message}
    </Text>
  ) : null;
