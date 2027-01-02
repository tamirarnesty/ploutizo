const DAY = { month: 'short', day: 'numeric' } as const;

const toDate = (isoDate: string) => new Date(`${isoDate}T00:00:00`);

// Most of a year, so a month alone can't mean two of them.
const RECENT_MS = 300 * 24 * 60 * 60 * 1000;

const isRecent = (date: Date) =>
  Math.abs(Date.now() - date.getTime()) < RECENT_MS;

/** "Nov 30", with the year once the month alone could mean another one. */
export const formatStatementDay = (isoDate: string) => {
  const date = toDate(isoDate);
  return date.toLocaleDateString('en-CA', {
    ...DAY,
    ...(isRecent(date) ? {} : { year: 'numeric' }),
  });
};

/** "Dec 1 to 23", "Nov 28 to Dec 23", or one day alone. */
export const formatStatementDates = ({
  from,
  to,
}: {
  from: string;
  to: string;
}) => {
  if (from === to) return formatStatementDay(to);
  const first = toDate(from);
  const last = toDate(to);
  const isSameYear = first.getFullYear() === last.getFullYear();
  const end =
    isSameYear && first.getMonth() === last.getMonth()
      ? `${last.getDate()}${isRecent(last) ? '' : `, ${last.getFullYear()}`}`
      : formatStatementDay(to);
  const start = isSameYear
    ? first.toLocaleDateString('en-CA', DAY)
    : formatStatementDay(from);
  return `${start} to ${end}`;
};
