export type PaidPeriod = {
  id: number;
  start_date: string;
  end_date: string;
  status: string;
};

type EventType = "membership_expiring" | "membership_expired" | "membership_renewed";
export type MemberNotificationEvent = {
  type: EventType;
  title: string;
  message: string;
  key: string;
  referenceId: number;
};

type Preferences = {
  expirationDays: number;
  expiring: boolean;
  expired: boolean;
};

const shortDate = (date: string) => date.split("-").reverse().join("/");
const dayNumber = (date: string) => Date.parse(date + "T00:00:00Z") / 86400000;
const byEndDesc = (a: PaidPeriod, b: PaidPeriod) =>
  b.end_date.localeCompare(a.end_date) || b.id - a.id;

/** Receives only paid, tenant-scoped periods and the database's Argentina business date. */
export function membershipNotificationEvents(
  periods: PaidPeriod[],
  today: string,
  preferences: Preferences,
): MemberNotificationEvent[] {
  const eligible = periods.filter(p => p.start_date < p.end_date &&
    ["active", "scheduled", "expired"].includes(p.status));
  const open = eligible.filter(p => p.status === "active" || p.status === "scheduled");
  const current = open.filter(p => p.start_date <= today && p.end_date > today)
    .sort(byEndDesc)[0];
  const upcoming = open.filter(p => p.start_date > today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || b.id - a.id)[0];
  const previous = eligible.filter(p => p.start_date <= today && p.end_date <= today)
    .sort(byEndDesc)[0];
  const events: MemberNotificationEvent[] = [];

  if (current) {
    const days = dayNumber(current.end_date) - dayNumber(today);
    const continuousRenewal = open.some(p => p.id !== current.id &&
      p.start_date <= current.end_date && p.end_date > current.end_date);
    if (preferences.expiring && days <= preferences.expirationDays && !continuousRenewal) {
      events.push({
        type: "membership_expiring",
        title: "Tu membresía está por vencer",
        message: "Tu membresía vence el " + shortDate(current.end_date) + ". Consultá tus opciones de renovación.",
        key: "expiring:" + current.id + ":" + current.end_date,
        referenceId: current.id,
      });
    }
  } else if (previous && preferences.expired) {
    // Only the last expired paid period, even if the member did not sign in on expiry day.
    events.push({
      type: "membership_expired",
      title: "Tu membresía venció",
      message: "Tu membresía venció el " + shortDate(previous.end_date) + ". Consultá tu membresía para renovarla.",
      key: "expired:" + previous.id + ":" + previous.end_date,
      referenceId: previous.id,
    });
  }

  // Confirm a paid renewal, not the first membership or an unpaid future period.
  const renewal = [upcoming, current].find(p => p && eligible.some(old =>
    old.id !== p.id && old.start_date < p.start_date && old.end_date < p.end_date));
  if (renewal) {
    events.push({
      type: "membership_renewed",
      title: "Renovación confirmada",
      message: "Tu renovación está pagada. Período del " + shortDate(renewal.start_date) +
        " al " + shortDate(renewal.end_date) + ".",
      key: "renewed:" + renewal.id + ":" + renewal.start_date + ":" + renewal.end_date,
      referenceId: renewal.id,
    });
  }
  return events;
}
