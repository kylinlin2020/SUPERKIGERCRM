export function localDay(draft: string): Date | undefined {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft);
  return parts
    ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
    : undefined;
}
