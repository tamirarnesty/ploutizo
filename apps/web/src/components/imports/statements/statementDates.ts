const DAY = { month: 'short', day: 'numeric' } as const;

const toDate = (isoDate: string) => new Date(`${isoDate}T00:00:00`);

// Most of a year, so a month alone can't mean two of them.
const RECENT_MS = 300 * 24 * 60 * 60 * 1000;

const isRecent = (date: Date) =>
  Math.abs(Date.now() - date.getTime()) < RECENT_MS;

// A year shows once the month alone could mean another one, and by itself when
// the two dates are in different years.
const formatter = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    ...DAY,
    ...(isRecent(date) ? {} : { year: 'numeric' }),
  });

/** "Nov 30" */
export const formatStatementDay = (isoDate: string) => {
  const date = toDate(isoDate);
  return formatter(date).format(date);
};

/** "Dec 1 to 23", "Nov 28 to Dec 23", or one day alone. */
export const formatStatementDates = ({
  from,
  to,
}: {
  from: string;
  to: string;
}) =>
  formatter(toDate(from))
    .formatRange(toDate(from), toDate(to))
    .replace(/\s*–\s*/, ' to ');
