import { useRef, useState } from 'react';

// "2026-09" ± n months, staying in the yyyy-mm shape the calendar keys on.
export function shiftMonth(month: string, by: number): string {
  const d = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1),
  );
  return d.toISOString().slice(0, 7);
}

export function useCalendarSelection() {
  // Days the reader has opened past the calendar's per-day cap.
  const [expandedDays, setExpandedDays] = useState<Set<string>>(
    () => new Set(),
  );
  // The day a phone's calendar shows the tasks of; unset, today when
  // the month shown is this one, else its first day.
  const [pickedDay, setPickedDay] = useState<string>();
  // Where a swipe across the phone's calendar started.
  const swipeStartRef = useRef<number | undefined>(undefined);

  return {
    expandedDays,
    setExpandedDays,
    pickedDay,
    setPickedDay,
    swipeStartRef,
  };
}
