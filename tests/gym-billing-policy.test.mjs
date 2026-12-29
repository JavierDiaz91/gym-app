import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BILLING_POLICY as defaults, MAX_MONEY_CENTS, validateBillingPolicy, simulateBillingPolicy, argentinaBillingDate } from "../lib/gym-billing-policy.ts";
const policy = overrides => ({ ...defaults, ...overrides });
const calendar = policy({ billingMode: "calendar_full", dueDay: 20 });
const daily = { ...calendar, surchargeMode: "daily", surchargeCents: 200000, capCents: 1000000 };
test("legacy rolling monthly default charges full price and end exclusive from start", () => {
  const r = simulateBillingPolicy(defaults, 3000000, "2027-01-15", "2027-01-15");
  assert.deepEqual([r.principalCents,r.surchargeCents,r.totalCents,r.dueDate,r.endDate], [3000000,0,3000000,"2027-01-15","2027-02-15"]);
});
test("monthly anniversary clamps to month end in leap and non-leap years", () => {
  assert.equal(simulateBillingPolicy(defaults, 100, "2024-01-31", "2024-01-31").endDate,"2024-02-29");
  assert.equal(simulateBillingPolicy(defaults, 100, "2027-01-31", "2027-01-31").endDate,"2027-02-28");
});
test("calendar cutoff and exact per-day surcharge with cap", () => {
  for (const [day,extra] of [[19,0],[20,0],[21,200000],[23,600000],[25,1000000],[31,1000000]]) {
    const r = simulateBillingPolicy(daily,3000000,"2027-01-01",`2027-01-${day}`);
    assert.equal(r.surchargeCents,extra);
    assert.equal(r.totalCents,3000000+extra);
    assert.equal(r.endDate,"2027-02-01");
  }
});
test("no surcharge accrued during grace days",()=>{
  assert.equal(simulateBillingPolicy({...daily,graceDays:2},3000000,"2027-01-01","2027-01-22").surchargeCents,0);
  assert.equal(simulateBillingPolicy({...daily,graceDays:2},3000000,"2027-01-01","2027-01-23").surchargeCents,200000);
});
test("fixed late fee is charged once, percentage on principal only",()=>{
  assert.equal(simulateBillingPolicy({...daily,surchargeMode:"fixed"},3000000,"2027-01-01","2027-01-25").surchargeCents,200000);
  const percent = {...calendar,surchargeMode:"percent",rateBasisPoints:500,capCents:1000000};
  assert.equal(simulateBillingPolicy(percent,3000000,"2027-01-01","2027-01-25").surchargeCents,150000);
});
test("prorates exact actual calendar days, including leap years, with cent rounding", () => {
  const p = {...calendar,billingMode:"calendar_prorated"};
  const r = simulateBillingPolicy(p,3000000,"2027-01-16","2027-01-16");
  assert.equal(r.periodDays,16);assert.equal(r.principalCents,1548387);
  assert.equal(simulateBillingPolicy(p,2900000,"2024-02-15","2024-02-15").principalCents,1500000);
  assert.equal(simulateBillingPolicy(p,3000000,"2027-04-16","2027-04-16").principalCents,1500000);
});
test("a new enrollment after cutoff cannot have a past deadline",()=>{
  const r = simulateBillingPolicy(daily,3000000,"2027-01-25","2027-01-25");
  assert.equal(r.dueDate,"2027-01-25");assert.equal(r.surchargeCents,0);
});
test("short month clamps cutoff; cross-month late days remain exact",()=>{
  const r = simulateBillingPolicy({...daily,dueDay:31},3000000,"2027-02-01","2027-03-02");
  assert.equal(r.dueDate,"2027-02-28");assert.equal(r.lateDays,2);assert.equal(r.surchargeCents,400000);assert.equal(r.afterPeriod,true);
});
test("rejects invalid input, negative and non-finite fee, missing caps, unsupported modes",()=>{
  for (const bad of [
    null, {...defaults,dueDay:32}, {...defaults,billingMode:"invalid"}, {...defaults,dueDay:20},
    {...daily,surchargeCents:-1}, {...daily,capCents:0}, {...daily,capCents:100}, {...daily,graceDays:32},
    {...daily,surchargeCents:NaN}, {...daily,surchargeCents:10.5}, {...daily,surchargeCents:MAX_MONEY_CENTS+1},
    {...defaults,surchargeCents:1}, {...daily,rateBasisPoints:1}, {...calendar,surchargeMode:"percent",rateBasisPoints:10001,capCents:1}
  ]) assert.throws(()=>validateBillingPolicy(bad));
});
test("rejects invalid dates, impossible dates, pre-start payment, and invalid price",()=>{
  for(const [amount,start,pay] of [[0,"2027-01-01","2027-01-01"],[3000000,"2027-02-30","2027-03-01"],[3000000,"2027-01-20","2027-01-19"],[Infinity,"2027-01-01","2027-01-01"]])
    assert.throws(()=>simulateBillingPolicy(defaults,amount,start,pay));
});
test("dates follow Argentina midnight",()=>{
  assert.equal(argentinaBillingDate(new Date("2026-12-29T02:59:59Z")),"2026-12-28");
  assert.equal(argentinaBillingDate(new Date("2026-12-29T03:00:00Z")),"2026-12-29");
});
test("large interval cannot exceed cap or lose precision",()=>{
  const r=simulateBillingPolicy({...daily,surchargeCents:MAX_MONEY_CENTS,capCents:MAX_MONEY_CENTS},MAX_MONEY_CENTS,"2027-01-01","9998-12-31");
  assert.equal(r.surchargeCents,MAX_MONEY_CENTS);assert.equal(r.totalCents,MAX_MONEY_CENTS*2);
});
