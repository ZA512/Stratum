import { useEffect, useState } from 'react';
import type { BoardTreeNode } from '@/features/boards/boards-api';

export const dueSelection = { overdue: true, today: true, week: false };
const civilDay = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

export function useCivilDay() {
  const [day, setDay] = useState(() => civilDay(new Date()));
  useEffect(() => {
    const refresh = () => setDay(civilDay(new Date()));
    const now = new Date();
    const timer = setTimeout(
      refresh,
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() -
        now.getTime() +
        50,
    );
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [day]);
  return day;
}
export function matchesDates(
  dueAt: string | null,
  behavior: string,
  dates: typeof dueSelection,
  day: number,
) {
  if (!dates.overdue && !dates.today && !dates.week) return true;
  if (!dueAt || behavior === 'DONE') return false;
  const diff = (civilDay(new Date(dueAt)) - day) / 86400000;
  return (
    (dates.overdue && diff < 0) ||
    (dates.today && diff === 0) ||
    (dates.week && diff >= 0 && diff <= (7 - new Date(day).getUTCDay()) % 7)
  );
}
export function countDue(nodes: BoardTreeNode[], day: number) {
  return new Set(
    nodes
      .filter((n) =>
        matchesDates(n.dueAt, n.columnBehaviorKey, dueSelection, day),
      )
      .map((n) => n.id),
  ).size;
}
