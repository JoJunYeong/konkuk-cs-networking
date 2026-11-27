import assert from "node:assert/strict";
import test from "node:test";
import { parseArchiveRoster, publicArchiveRoster } from "../assets/archive-roster.js";
import { maskParticipantName, participantKey, participationTier, summarizeParticipation } from "../assets/participation.js";

test("the history display masks exactly the final character of a recorded name", () => {
  assert.equal(maskParticipantName("  홍길동  "), "홍길*");
  assert.equal(maskParticipantName("외"), "*");
  assert.equal(maskParticipantName("홍길" + "동".normalize("NFD")), "홍길*");
  assert.equal(maskParticipantName("Alex"), "Ale*");
  assert.equal(maskParticipantName("  "), "");
  assert.equal(maskParticipantName(undefined), "");
});

test("archive edits keep the original prefix and tier, including decomposed Hangul", () => {
  const input = `김가${"상".normalize("NFD")}\t골드\r\nDana-K\t실버\r\n외\t다이아\n유가*\t브론즈\n`;
  const rows = [
    { maskedName: "김가*", tier: "골드" },
    { maskedName: "Dana-*", tier: "실버" },
    { maskedName: "*", tier: "다이아" },
    { maskedName: "유가*", tier: "브론즈" },
  ];
  assert.deepEqual(parseArchiveRoster(input), rows);
  assert.deepEqual(publicArchiveRoster(rows), rows);
  assert.deepEqual(parseArchiveRoster(" \n"), []);
});

test("the archive accepts only masked names and known tiers on the public page", () => {
  const row = { maskedName: "김가*", tier: "플래티넘" };
  assert.deepEqual(publicArchiveRoster([
    { ...row, internalId: "sample" },
    { ...row, maskedName: "김가상" },
    { ...row, maskedName: "김**" },
    { ...row, maskedName: "<img>*" },
    { ...row, tier: "미정" },
    null,
  ]), [row]);
  assert.deepEqual(publicArchiveRoster(undefined), []);
  assert.throws(() => parseArchiveRoster("김가상\t골드\t01000000000"), /1번째 줄/);
  assert.throws(() => parseArchiveRoster("김가상\t미정"), /1번째 줄/);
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
