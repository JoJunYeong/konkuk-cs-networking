import assert from "node:assert/strict";
import { test } from "node:test";
import { automaticArchiveRecord, mergeArchiveRecords } from "../assets/admin-archive.js";
import { publicRegistrationCount, scheduledRounds } from "../assets/archive-rounds.js";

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

test("the public schedule and archive separate completed rounds at their local end time", () => {
  const older = { ...event, id: "2026-Q3", dateLabel: "2026년 9월 17일(목)" };
  const example = { ...older, id: "2026-Q2", notice: "지난 회차 · 예시 데이터" };
  const rounds = [example, older, event];
  assert.deepEqual(scheduledRounds(rounds, [], end - 1).map(({ id }) => id), [event.id]);
  assert.deepEqual(mergeArchiveRecords([], rounds, end - 1).map(({ id }) => id), [older.id]);
  assert.deepEqual(scheduledRounds(rounds, [], end), []);
  assert.deepEqual(mergeArchiveRecords([], rounds, end).map(({ id }) => id), [older.id, event.id]);
  assert.deepEqual(scheduledRounds([event], [{ id: event.id }], end - 1), []);
});

test("published application counts distinguish zero and missing data", () => {
  const doc = (integerValue) => ({ fields: { count: { integerValue } } });
  assert.equal(publicRegistrationCount(doc("10")), 10);
  assert.equal(publicRegistrationCount(doc("0")), 0);
  for (const input of [null, {}, doc("-1"), doc("1.5"), doc("9007199254740993")]) {
    assert.equal(publicRegistrationCount(input), null);
  }
});
