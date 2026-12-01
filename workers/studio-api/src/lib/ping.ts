// "Ping the artist now" (Art-Talk-Back#71, D-185). Offered only while on and inside the artist's reachable hours;
// each ping is an urgent inquiry (always emailed) that also rings through to their phone as an Art Show Chat push.
import type { z } from "zod";
import type { SitePing } from "@studio/core";

export const PING_LIMITS = { perVisitorPerDay: 2, perStudioPerDay: 20 } as const;
const DEFAULT = { from: "09:00", to: "21:00", timezone: "America/New_York" };

/** Minutes since midnight at `iso` in `tz` (falls back to New York for an unknown zone). */
function minutesIn(iso: string, tz: string): number {
  const fmt = (zone: string) => new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  let f: Intl.DateTimeFormat;
  try { f = fmt(tz); } catch { f = fmt(DEFAULT.timezone); }
  const parts = Object.fromEntries(f.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Is a ping offered right now? On, and inside the hours (an overnight span like 21:00–02:00 works too). */
export function pingOpen(p: z.infer<typeof SitePing> | undefined, now: string): boolean {
  if (!p?.enabled) return false;
  const at = minutesIn(now, p.timezone || DEFAULT.timezone);
  const from = mins(p.from ?? DEFAULT.from), to = mins(p.to ?? DEFAULT.to);
  return from <= to ? at >= from && at < to : at >= from || at < to;
}

/** Ring the artist's phone through Art Show Chat. Never throws: the email is the backup. */
export async function pushPing(url: string | undefined, alert: { title: string; body: string; link: string }): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(alert) });
    await res.body?.cancel();
    return res.ok;
  } catch (e) {
    console.warn("ping push", String(e));
    return false;
  }
}
