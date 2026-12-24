/**
 * When parents may place an order.
 *
 * Ordering opens on the 1st of each month, plus any extra day the office has
 * set below. Everything here is worked out in Chicago time, not the visitor's
 * own timezone — a parent travelling, or a phone set to the wrong zone, must
 * still see the same answer as the school.
 */

const SCHOOL_TIMEZONE = "America/Chicago";

/**
 * Extra days the office has opened ordering on, besides the 1st.
 *
 * `date` is the day ordering is open. `covers` names the 1st that opening
 * stands in for, when a month's opening is moved — and moving it means
 * exactly that: the 1st it replaces stops being an opening day, so parents
 * are not told to come back a day later for the same month.
 *
 * Past entries can be left here; they are ignored once the day has gone by.
 */
const EXTRA_OPEN_DATES: { date: string; covers?: string }[] = [
  // January's opening, moved to the Thursday before so it lands on a school day.
  { date: "2026-12-31", covers: "2027-01-01" },
];

/** Today's date as the school sees it. */
export function schoolToday(now: Date = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SCHOOL_TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

export type OrderingWindow = {
  isOpen: boolean;
  /** 'Sunday, November 1' — the next day ordering opens. */
  nextOpensLabel: string;
  /** Whole days until it opens. 0 when open today. */
  daysUntilOpen: number;
  /** 'November' — the month this opening covers. */
  nextOpensMonth: string;
};

/** Midday, so no daylight-saving edge can land the date on the wrong day. */
function noon(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 12, 0, 0);
}

function parseNoon(iso: string): Date | null {
  const [y, m, d] = iso.split("-").map(Number);
  return [y, m, d].every(Number.isFinite) ? noon(y, m, d) : null;
}

function isoOf(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The 1sts that an entry above has moved, and which therefore no longer open. */
const MOVED_FIRSTS = new Set(
  EXTRA_OPEN_DATES
    .filter((e) => e.covers && e.covers !== e.date)
    .map((e) => e.covers as string)
);

/** The next 1st after today that has not been moved elsewhere. */
function nextRegularFirst(year: number, month: number): Date {
  let y = year;
  let m = month + 1;
  if (m > 12) { m = 1; y += 1; }

  // Two years is far more than enough; the guard just stops a runaway loop.
  for (let i = 0; i < 24; i++) {
    if (!MOVED_FIRSTS.has(isoOf(y, m, 1))) return noon(y, m, 1);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return noon(y, m, 1);
}

export function getOrderingWindow(now: Date = new Date()): OrderingWindow {
  const { year, month, day } = schoolToday(now);
  const todayNoon = noon(year, month, day);

  const extras = EXTRA_OPEN_DATES
    .map((e) => ({ opens: parseNoon(e.date), covers: parseNoon(e.covers ?? e.date) }))
    .filter((e): e is { opens: Date; covers: Date } => Boolean(e.opens && e.covers));

  const extraToday = extras.find((e) => e.opens.getTime() === todayNoon.getTime());
  const regularFirstToday = day === 1 && !MOVED_FIRSTS.has(isoOf(year, month, day));
  const isOpen = regularFirstToday || Boolean(extraToday);

  // The next unmoved 1st, and the soonest extra day still ahead of us.
  const nextFirst = nextRegularFirst(year, month);
  const nextExtra = extras
    .filter((e) => e.opens.getTime() > todayNoon.getTime())
    .sort((a, b) => a.opens.getTime() - b.opens.getTime())[0];

  let opensOn: Date;
  let covers: Date;

  if (isOpen) {
    opensOn = todayNoon;
    covers = extraToday ? extraToday.covers : todayNoon;
  } else if (nextExtra && nextExtra.opens.getTime() < nextFirst.getTime()) {
    opensOn = nextExtra.opens;
    covers = nextExtra.covers;
  } else {
    opensOn = nextFirst;
    covers = nextFirst;
  }

  const daysUntilOpen = Math.max(
    0,
    Math.round((opensOn.getTime() - todayNoon.getTime()) / 86_400_000)
  );

  return {
    isOpen,
    daysUntilOpen,
    nextOpensLabel: opensOn.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    }),
    nextOpensMonth: covers.toLocaleDateString("en-US", { month: "long" }),
  };
}
