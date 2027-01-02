/** First and last of some YYYY-MM-DD dates, or null when there are none. */
export const dateSpan = (
  dates: readonly string[]
): { from: string; to: string } | null => {
  const sorted = [...dates].sort();
  const to = sorted.at(-1);
  return to === undefined ? null : { from: sorted[0], to };
};
