import test from "node:test";
import assert from "node:assert/strict";
import { membershipNotificationEvents as events } from "../lib/member-notification-events.ts";
const today = "2026-12-21";
const prefs = { expirationDays: 3, expiring: true, expired: true };
const current = { id: 16, start_date: "2026-12-06", end_date: "2026-12-23", status: "active" };
const next = { id: 17, start_date: "2026-12-23", end_date: "2027-01-23", status: "scheduled" };
const types = (periods, date = today, preferences = prefs) => events(periods, date, preferences).map(e => e.type);
test("upcoming expiration follows configured threshold, Argentina dates and stable key", () => {
  const [event] = events([current], today, prefs);
  assert.equal(event.key, "expiring:16:2026-12-23");
  assert.match(event.message, /23\/12\/2026/);
  assert.equal(event.referenceId, 16);
  assert.deepEqual(types([current], "2026-12-20"), ["membership_expiring"]);
  assert.deepEqual(types([current], "2026-12-19"), []);
  assert.deepEqual(types([current], today, {...prefs, expirationDays: 1}), []);
  assert.deepEqual(types([current], today, {...prefs, expiring: false}), []);
});
test("expiration is date based before stored status sync, including missed login days", () => {
  assert.deepEqual(types([current], "2026-12-23"), ["membership_expired"]);
  assert.deepEqual(types([{...current, status: "expired"}], "2026-12-30"), ["membership_expired"]);
  assert.deepEqual(types([current], "2026-12-23", {...prefs, expired: false}), []);
});
test("paid contiguous renewal suppresses redundant warning and confirms renewal", () => {
  assert.deepEqual(types([current, next]), ["membership_renewed"]);
  assert.deepEqual(types([current, next], "2026-12-23"), ["membership_renewed"]);
  assert.equal(events([current, next], today, prefs)[0].key, events([current, next], "2026-12-23", prefs)[0].key);
});
test("a gap still produces expiration warning even with a paid future renewal", () => {
  const gap = {...next, start_date: "2026-12-24"};
  assert.deepEqual(types([current, gap]), ["membership_expiring", "membership_renewed"]);
  assert.deepEqual(types([current, gap], "2026-12-23"), ["membership_expired", "membership_renewed"]);
});
test("no first membership renewal, cancelled periods ignored", () => {
  assert.deepEqual(types([next]), []);
  assert.deepEqual(types([current, {...next, status: "cancelled"}]), ["membership_expiring"]);
  assert.deepEqual(types([]), []);
});
test("past expiration not reported when there is a valid paid period", () => {
  assert.deepEqual(types([current, next], "2027-01-05"), ["membership_renewed"]);
});
test("latest expired is selected, not all historical subscriptions", () => {
  const old = {id: 1, start_date: "2026-10-01", end_date: "2026-11-01", status: "expired"};
  const expired = events([old, current], "2026-12-25", prefs);
  assert.equal(expired.length, 1);
  assert.equal(expired[0].referenceId, 16);
});
