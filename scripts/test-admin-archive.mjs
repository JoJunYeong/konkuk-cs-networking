import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { automaticArchiveRecord, mergeArchiveRecords, mergeSavedArchive, recordedAttendance } from "../assets/archive.js";

const event = {
  id: "2026-Q4",
  status: "open",
  dateLabel: "2026년 11월 27일(금)",
  time: "19:30 시작 · 22:00 종료",
  venue: "테스트 모임 장소",
  capacity: 40,
  registrationDeadline: "2026-11-26T15:00:00Z",
};
const end = Date.parse("2026-11-27T13:00:00Z");

test("archives after the Korea event end and excludes unrecorded attendance", () => {
  assert.equal(automaticArchiveRecord(event, end - 1), null);
  assert.equal(automaticArchiveRecord({ ...event, status: "closed" }, end - 1), null);
  const record = automaticArchiveRecord(event, end);
  assert.equal(record.id, event.id);
  assert.equal(record.date, "2026-11-27");
  assert.equal(record.venue, event.venue);
  assert.equal(Object.hasOwn(record, "attendees"), false);
  assert.equal(Object.hasOwn(record, "registrationDeadline"), false);
});

test("uses the explicit end time for a rescheduled event", () => {
  const rescheduled = { ...event, eventEndAt: "2026-11-27T22:30:00+09:00" };
  assert.equal(automaticArchiveRecord(rescheduled, end), null);
  assert.equal(automaticArchiveRecord(rescheduled, end + 1800000).date, "2026-11-27");
  assert.equal(automaticArchiveRecord({ ...event, eventEndAt: "2026-11-27T22:00" }, end), null);
});

test("skips drafts, explicitly excluded events, and ambiguous schedules", () => {
  for (const override of [
    { status: "upcoming" },
    { excludeFromHistory: true },
    { dateLabel: "지난 회차" },
    { dateLabel: "2026년 2월 30일" },
    { time: "19:30 시작" },
    { eventEndAt: "2026-02-30T22:00:00+09:00" },
  ]) {
    assert.equal(automaticArchiveRecord({ ...event, ...override }, end), null);
  }
});

test("merges saved records and keeps older automatic rounds in chronological order", () => {
  const older = { ...event, id: "2026-Q3", dateLabel: "2026년 9월 17일(목)" };
  const legacy = { id: "networking-day-2023-03", date: "2023-12-15", sequence: 3, attendees: 25 };
  const curated = { ...automaticArchiveRecord(event, end), sequence: 5, attendees: 0, photoId: "published-photo" };
  const records = mergeArchiveRecords([legacy, curated], [event, older], end);
  assert.deepEqual(records.map(({ id, sequence }) => [id, sequence]), [[legacy.id, 3], [older.id, 4], [curated.id, 5]]);
  assert.equal(records[2], curated);
});


test("retains bundled records including the 2023 attendance and counts a saved zero", () => {
  const { events: bundled } = JSON.parse(readFileSync(new URL("../data/history.json", import.meta.url), "utf8"));
  assert.equal(bundled.length, 3);
  const manual = { ...automaticArchiveRecord(event, end), sequence: 4, attendees: 0 };
  const records = mergeArchiveRecords(mergeSavedArchive(bundled, [manual]), [event], end);
  assert.equal(records.length, 4);
  assert.equal(records.reduce((sum, entry) => sum + (recordedAttendance(entry.attendees) ?? 0), 0), 78);
  assert.equal(recordedAttendance(records.at(-1).attendees), 0);
  for (const unknown of [undefined, null, "", " ", -1]) assert.equal(recordedAttendance(unknown), null);
});
