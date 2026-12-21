import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { notificationInboxQuery } from "../lib/notification-inbox.ts";
import { formatNotificationMessage, resolutionLabel } from "../lib/notification-presentation.ts";

test("legacy admin membership messages use calendar dates without timezone shifts", () => {
  assert.equal(formatNotificationMessage("Prueba6 venció el 2026-12-21", "membership_expired"), "Prueba6 venció el 21/12/2026");
  assert.equal(formatNotificationMessage("Prueba6 vence el 2026-12-25", "membership_expiring"), "Prueba6 vence el 25/12/2026");
  assert.equal(formatNotificationMessage("Tu membresía vence el 25/12/2026.", "membership_expiring"), "Tu membresía vence el 25/12/2026.");
  assert.equal(formatNotificationMessage("Pago 2026-12-21", "payment_received"), "Pago 2026-12-21");
  assert.equal(formatNotificationMessage("Fecha 2026-02-30", "membership_expiring"), "Fecha 2026-02-30");
});
test("admin inbox query uses only admin table and trusted gym parameter", () => {
  const { query, parameters } = notificationInboxQuery({kind:"admin", gymId:5});
  assert.deepEqual(parameters, [5]);
  assert.match(query, /public\.gym_notifications n/);
  assert.doesNotMatch(query, /public\.member_notifications/);
  assert.match(query, /n\.gym_id = \$1::integer/);
  assert.match(query, /m\.gym_id = n\.gym_id/);
  assert.match(query, /plan\.gym_id = m\.gym_id/);
});
test("member inbox query isolates gym and member in history and count", () => {
  const { query, parameters } = notificationInboxQuery({kind:"member", gymId:5, memberId:9});
  assert.deepEqual(parameters, [5,9]);
  assert.match(query, /public\.member_notifications n/);
  assert.doesNotMatch(query, /public\.gym_notifications/);
  assert.match(query, /n\.gym_id = \$1::integer AND n\.member_id = \$2::integer/);
  assert.match(query, /latest\.gym_id = \$1::integer AND latest\.member_id = \$2::integer/);
  assert.match(query, /m\.gym_id = n\.gym_id AND m\.id = n\.member_id/);
  assert.match(query, /replacement\.member_id = m\.id/);
  assert.match(query, /read_at IS NULL AND resolution IS NULL/);
});
test("projection remains read-only, separates date correction from regularization and preserves history", () => {
  const { query } = notificationInboxQuery({kind:"member", gymId:5, memberId:9});
  assert.doesNotMatch(query, /\b(?:UPDATE|DELETE|INSERT|ALTER)\b/i);
  assert.match(query, /replacement\.payment_status = 'paid'/);
  assert.match(query, /replacement\.start_date <= public\.kivra_today\(\)/);
  assert.match(query, /replacement\.start_date <= old\.end_date/);
  assert.match(query, /replacement\.status = 'expired' AND replacement\.end_date <= public\.kivra_today\(\)/);
  assert.match(query, /THEN 'regularized'/);
  assert.match(query, /THEN 'date_changed'/);
  assert.match(query, /created_at DESC, id DESC LIMIT 100/);
  assert.equal(resolutionLabel("regularized"), "Resuelta");
  assert.equal(resolutionLabel("date_changed"), "Fecha actualizada");
  assert.equal(resolutionLabel(null), null);
});
test("routes derive identity from session and updates remain scoped", () => {
  const admin = readFileSync(new URL("../app/api/admin/notifications/route.ts", import.meta.url), "utf8");
  const member = readFileSync(new URL("../app/api/member/notifications/route.ts", import.meta.url), "utf8");
  assert.match(admin, /role !== "admin"/);
  assert.match(admin, /notificationInboxQuery\(\{kind:"admin", gymId:Number\(id\)\}\)/);
  assert.match(admin, /UPDATE gym_notifications SET read_at=NOW\(\) WHERE gym_id=\$\{id\}/);
  assert.match(member, /role !== "member"/);
  assert.match(member, /m\.user_id = \$\{session\.id\} AND m\.gym_id = \$\{session\.gymId\}/);
  assert.match(member, /notificationInboxQuery\(\{ kind: "member", gymId, memberId \}\)/);
  assert.equal((member.match(/UPDATE public\.member_notifications SET read_at = now\(\)\s+WHERE gym_id = \$\{gymId\} AND member_id = \$\{memberId\}/g) ?? []).length, 2);
  for (const route of [admin,member]) assert.match(route, /request\.headers\.get\("origin"\) !== new URL\(request\.url\)\.origin/);
});
