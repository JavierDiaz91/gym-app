import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getMemberMembershipOverview, hasPendingMembershipPayment, membershipPaymentLabel } from "../lib/member-membership-overview.ts";

const previous = { plan_name: "Mensual", start_date: "2026-12-02", end_date: "2026-12-19", payment_status: "paid" };
const upcoming = { plan_name: "Mensual", start_date: "2027-01-02", end_date: "2027-02-02", payment_status: "paid" };

test("a paid expired membership remains visible and is not counted as a current payment pending", () => {
  const member = { status: "active", previous_membership: previous };
  assert.deepEqual(getMemberMembershipOverview(member), { kind: "expired", period: previous, upcoming: null });
  assert.equal(hasPendingMembershipPayment(member), false);
  assert.equal(membershipPaymentLabel(previous.payment_status), "Pagado");
});

test("a gap before a paid renewal displays both periods separately", () => {
  assert.deepEqual(getMemberMembershipOverview({ previous_membership: previous, upcoming_membership: upcoming }),
    { kind: "expired", period: previous, upcoming });
});

test("an already valid scheduled renewal is displayed as current, even before status synchronization", () => {
  const member = { plan_name: "Mensual", subscription_status: "scheduled", subscription_payment_status: "paid",
    subscription_start: "2026-12-19", subscription_end: "2027-01-19", previous_membership: previous };
  assert.equal(getMemberMembershipOverview(member).kind, "current");
  assert.equal(getMemberMembershipOverview(member).period.end_date, "2027-01-19");
});

test("administrative suspension does not replace membership information", () => {
  const member = { status: "suspended", plan_name: "Mensual", subscription_payment_status: "paid", upcoming_membership: upcoming };
  assert.equal(getMemberMembershipOverview(member).kind, "current");
  assert.equal(getMemberMembershipOverview(member).upcoming, upcoming);
});

test("future-only membership is not confused with no membership", () => {
  assert.equal(getMemberMembershipOverview({ upcoming_membership: upcoming }).kind, "scheduled");
  assert.equal(getMemberMembershipOverview({}).kind, "none");
});

test("only open period payment pending contributes to the pending indicator", () => {
  assert.equal(hasPendingMembershipPayment({ plan_name: "Mensual", subscription_payment_status: "pending" }), true);
  assert.equal(hasPendingMembershipPayment({ previous_membership: { ...previous, payment_status: "pending" } }), false);
  assert.equal(hasPendingMembershipPayment({ upcoming_membership: { ...upcoming, payment_status: "pending" } }), true);
});

test("both admin queries preserve current eligibility and separately scope past/future plans to the tenant", () => {
  const source = readFileSync(new URL("../app/actions.ts", import.meta.url), "utf8");
  const start = source.indexOf("export async function getMembers(");
  const mid = source.indexOf("export async function getMemberById(", start);
  const end = source.indexOf("export async function createMember(", mid);
  for (const query of [source.slice(start, mid), source.slice(mid, end)]) {
    assert.match(query, /sub\.start_date <= public\.kivra_today\(\)\s+AND sub\.end_date > public\.kivra_today\(\)\s+AND sub\.status IN \('active', 'scheduled'\)/);
    assert.match(query, /sub\.end_date <= public\.kivra_today\(\)/);
    assert.match(query, /sub\.start_date > public\.kivra_today\(\)/);
    assert.equal((query.match(/p\.gym_id = m\.gym_id/g) ?? []).length, 3);
    assert.match(query, /m\.gym_id = \$\{session\.gymId\}/);
  }
});
