/** The calendar day (`YYYY-MM-DD`) it is at `now` in the household's time zone. */
export function todayInTimeZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  /** The text of one part of the date. */
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** A `YYYY-MM-DD` date as dd/mm/aaaa (GER-01). */
export function formatCalendarDate(date: string): string {
  return date.split('-').reverse().join('/');
}

/** A UTC timestamp as "dd/mm/aaaa às hh:mm" on the household's clock, whatever the device's time zone (AF-05, GER-01). */
export function formatDateTimeInTimeZone(instant: string, timeZone: string): string {
  const moment = new Date(instant);
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(moment);
  return `${formatCalendarDate(todayInTimeZone(moment, timeZone))} às ${time}`;
}
