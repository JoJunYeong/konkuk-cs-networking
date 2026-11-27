import { rankRosterRows, rosterRowId } from "../assets/public-roster.js";
import assert from "node:assert/strict";
import test from "node:test";
import { maskParticipantName, participantKey, participationTier, summarizeParticipation } from "../assets/participation.js";

test("the history display masks exactly the final character of a recorded name", () => {
  assert.equal(maskParticipantName("  홍길동  "), "홍길*");
  assert.equal(maskParticipantName("외"), "*");
  assert.equal(maskParticipantName("홍길" + "동".normalize("NFD")), "홍길*");
  assert.equal(maskParticipantName("Alex"), "Ale*");
  assert.equal(maskParticipantName("  "), "");
  assert.equal(maskParticipantName(undefined), "");
});

test("tier thresholds use disjoint ranges", () => {
  const counts = [0, 4, 5, 9, 10, 14, 15, 19, 20, 21];
  assert.deepEqual(counts.map((count) => participationTier(count).key), [
    "bronze", "bronze", "silver", "silver", "gold", "gold", "platinum", "platinum", "diamond", "diamond",
  ]);
});

test("rank counts one confirmation per person and round, with just three places", () => {
  function rows(name, digits, total) {
    return Array.from({ length: total }, (_, index) => ({
      id: `${digits}-${index}`,
      name,
      phoneDigits: digits,
      status: "confirmed",
      eventId: `${2021 + index}-Q4`,
    }));
  }
  const four = rows("정가상", "01000000004", 4);
  const three = rows("김가상", "01000000003", 3);
  const tie = rows("이가상", "01000000030", 3);
  const two = rows("박가상", "01000000002", 2);
  const registrations = [
    ...tie, ...two, ...three, ...four,
    { ...four[0], id: "duplicate", phoneDigits: null, phone: "+82 10-0000-0004" },
    { ...four[0], id: "pending", eventId: "2026-Q4", status: "payment_reported" },
    { ...four[0], id: "refund", eventId: "2025-Q4", status: "refund_completed" },
  ];
  const ranks = summarizeParticipation(registrations);
  assert.deepEqual([...ranks.values()].map(({ name, count, place }) => [name, count, place]), [
    ["정가상", 4, 1], ["김가상", 3, 2], ["이가상", 3, 3], ["박가상", 2, null],
  ]);
  assert.equal(ranks.get(participantKey(four[0])).rounds.has("2026-Q4"), false);
  assert.notEqual(participantKey({ id: "legacy-a", name: "동명이인" }), participantKey({ id: "legacy-b", name: "동명이인" }));
});


test("projects masked names and orders unique participants by accumulated confirmed rounds", async () => {
  let id = 0;
  const registrations = [];
  const eventId = "2026-Q3";
  function add(name, phone, otherRounds) {
    for (const round of [eventId, ...otherRounds]) {
      registrations.push({ id: (++id).toString(16).padStart(32, "0"), name, phone, eventId: round, status: "confirmed" });
    }
  }
  const rounds = Array.from({ length: 11 }, (_, index) => `${2020 + Math.floor(index / 4)}-Q${index % 4 + 1}`);
  add("가은나", "01012340001", rounds.slice(0, 4));
  add("나은이", "01012340002", rounds.slice(0, 5));
  add("나은이", "01012340002", []);
  add("다은삼", "01012340003", rounds);
  add("미확정", "01012340004", []);
  registrations.at(-1).status = "payment_reported";
  const rows = (await rankRosterRows(registrations)).filter((row) => row.eventId === eventId);
  assert.deepEqual(rows.map((row) => row.data), [
    { maskedName: "다은*", tier: "골드", order: 1 },
    { maskedName: "나은*", tier: "실버", order: 2 },
    { maskedName: "나은*", tier: "실버", order: 2 },
    { maskedName: "가은*", tier: "실버", order: 3 },
  ]);
  assert.equal(rows[0].rowId, await rosterRowId(registrations.find(({ name }) => name === "다은삼").id));
});
