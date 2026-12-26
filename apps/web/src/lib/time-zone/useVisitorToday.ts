import { useRouteContext } from '@tanstack/react-router';
import { useToday } from '@ploutizo/ui/hooks/use-today';
import { calendarDateIn } from './visitor-time-zone';

/** `useToday`, hydrating from the day the server drew in the visitor's zone. */
export const useVisitorToday = () => {
  const { timeZone } = useRouteContext({ from: '/_layout' });
  return useToday(calendarDateIn(timeZone));
};
