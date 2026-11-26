// Date helpers. Brazil (America/Sao_Paulo) has had no DST since 2019: fixed UTC-03:00.
// Workspaces in other zones would plug a tz database in here; the rest of the code only uses these helpers.

export const SAO_PAULO_OFFSET_MIN = -180;

export function daysBetween(fromISO: string, to: Date): number {
  const from = new Date(fromISO.length === 10 ? fromISO + "T12:00:00Z" : fromISO);
  return Math.floor((to.getTime() - from.getTime()) / 86_400_000);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86_400_000);
}

export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Local wall-clock parts in São Paulo for a UTC instant. */
export function localParts(d: Date, offsetMin = SAO_PAULO_OFFSET_MIN) {
  const l = new Date(d.getTime() + offsetMin * 60_000);
  return { y: l.getUTCFullYear(), m: l.getUTCMonth(), day: l.getUTCDate(), hour: l.getUTCHours(), minute: l.getUTCMinutes(), weekday: l.getUTCDay() };
}

/** UTC instant for a São Paulo local wall-clock time. */
export function fromLocal(y: number, m: number, day: number, hour: number, minute = 0, offsetMin = SAO_PAULO_OFFSET_MIN): Date {
  return new Date(Date.UTC(y, m, day, hour, minute) - offsetMin * 60_000);
}

export const WEEKDAYS_PT = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

export function formatDateTimePt(iso: string): string {
  const p = localParts(new Date(iso));
  return `${String(p.day).padStart(2, "0")}/${String(p.m + 1).padStart(2, "0")} às ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

export function formatDatePt(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
