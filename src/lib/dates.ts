/**
 * Date labels in an organization's time zone: "11 Dec, 14:05" for tables (the date with its year
 * instead of the time when it isn't this year), and "2026-12-11 14:05" for tooltips and exports.
 */
export function dateLabeller(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const short = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const withYear = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });
  const pick = (d: Date) =>
    Object.fromEntries(parts.formatToParts(d).map((x) => [x.type, x.value]));
  const thisYear = pick(now).year;
  return (iso: string) => {
    const d = new Date(iso);
    const p = pick(d);
    return {
      stamp: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`,
      date: p.year === thisYear ? short.format(d) : withYear.format(d),
    };
  };
}

/** "13 Nov – 12 Dec 2026" for the days in [from, to): the last day shown is the one before `to`. */
export function daySpanText(timeZone: string) {
  const day = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone,
  });
  const dayYear = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });
  return (from: string, to: string) =>
    `${day.format(new Date(from))} – ${dayYear.format(new Date(Date.parse(to) - 1))}`;
}

/** The calendar day ("2026-12-12") at a moment in a time zone. */
export function localDay(timeZone: string, at = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone,
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

/** A calendar day ("2026-12-12") moved by a number of days. */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
