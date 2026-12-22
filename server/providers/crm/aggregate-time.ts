// The instant a min() or max() over a datetimeTz column stands for, in
// milliseconds since the epoch, or 0 when there is none.
//
// An aggregate comes back without its column's type, so the database layer
// does not decode it the way it decodes a plain column. PostgreSQL still
// hands back the right Date and SQLite text with its zone, but the MySQL
// driver reads the stored UTC wall time as the host's local time: the Date
// is off by the host's offset wherever the server does not run in UTC.
// Reading that local reading back as UTC restores the instant. Text without
// a zone is the stored UTC wall time too.
export function aggregateInstant(dialect: string, value: unknown): number {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return 0;
    if (dialect !== 'mysql') return value.getTime();
    return Date.UTC(
      value.getFullYear(),
      value.getMonth(),
      value.getDate(),
      value.getHours(),
      value.getMinutes(),
      value.getSeconds(),
      value.getMilliseconds(),
    );
  }
  if (typeof value !== 'string' || !value) return 0;
  const text = value.trim().replace(' ', 'T');
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}Z`;
  return Date.parse(zoned) || 0;
}

// The same instant as ISO text, or null when there is none.
export function aggregateIso(dialect: string, value: unknown): string | null {
  const at = aggregateInstant(dialect, value);
  return at ? new Date(at).toISOString() : null;
}
