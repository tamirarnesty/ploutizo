import { useRouteContext } from '@tanstack/react-router';
import { useToday } from '@ploutizo/ui/hooks/use-today';

/** `useToday`, hydrating from the day the server drew in the visitor's zone. */
export const useVisitorToday = () => {
  const { today } = useRouteContext({ from: '/_layout' });
  return useToday(today);
};
