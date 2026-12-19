import test from "node:test";
import assert from "node:assert/strict";
import { attendanceToday, shiftAttendanceDate, validAttendanceFilter, attendanceCsv, attendanceSearchTerm } from "../lib/attendance-management.ts";

test("attendance day follows Argentine local midnight", () => {
  assert.equal(attendanceToday(new Date("2026-12-19T02:59:59Z")), "2026-12-18");
  assert.equal(attendanceToday(new Date("2026-12-19T03:00:00Z")), "2026-12-19");
});

test("date presets cross months and leap years correctly", () => {
  assert.equal(shiftAttendanceDate("2024-03-01", -1), "2024-02-29");
  assert.equal(shiftAttendanceDate("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftAttendanceDate("2026-12-18", -6), "2026-12-12");
});

test("filters accept today and exactly 366 inclusive dates", () => {
  const today = attendanceToday();
  assert.equal(validAttendanceFilter({ from: today, to: today, query: "" }), true);
  assert.equal(validAttendanceFilter({ from: shiftAttendanceDate(today, -365), to: today, query: "Socio" }), true);
});

test("filters reject malformed, reversed, excessive and future dates", () => {
  const today = attendanceToday();
  for (const filter of [
    null,
    { from: "2024-02-30", to: "2024-03-01", query: "" },
    { from: shiftAttendanceDate(today, -366), to: today, query: "" },
    { from: today, to: shiftAttendanceDate(today, -1), query: "" },
    { from: today, to: shiftAttendanceDate(today, 1), query: "" },
    { from: today, to: today, query: "a".repeat(121) },
    { from: today, to: today, query: null },
  ]) assert.equal(validAttendanceFilter(filter), false);
});

test("CSV preserves local Excel separators, accents, quotes and neutralizes formulas", () => {
  const record = { id: "1", memberId: 123, name: 'María "Paz"; Díaz', date: "18/12/2026", time: "07:30:00" };
  const csv = attendanceCsv([record, { ...record, name: "=SUM(A1:A2)" }, { ...record, name: "  +123" }]);
  assert.ok(csv.startsWith('\uFEFF"ID de socio";"Socio";"Fecha";"Hora";"Estado"\r\n'));
  assert.ok(csv.includes('"123";"María ""Paz""; Díaz";"18/12/2026";"07:30:00";"Registrado"'));
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
  assert.ok(csv.includes('"\'  +123"'));
});

test("numeric searches require an exact ID or DNI; text permits partial matches", () => {
  assert.deepEqual(attendanceSearchTerm(" 10 "), { term: "10", allowPartial: false });
  assert.deepEqual(attendanceSearchTerm("12345678"), { term: "12345678", allowPartial: false });
  assert.deepEqual(attendanceSearchTerm(" Lucía "), { term: "lucía", allowPartial: true });
  assert.deepEqual(attendanceSearchTerm("10@Example.com"), { term: "10@example.com", allowPartial: true });
  assert.deepEqual(attendanceSearchTerm(" "), { term: "", allowPartial: false });
});
