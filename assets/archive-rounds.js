const koreaOffset = 9 * 60 * 60 * 1000;
const quarterPattern = /^(\d{4})-Q([1-4])$/;

function koreanDay(millis) {
  return new Date(millis + koreaOffset).toISOString().slice(0, 10);
}

function eventDate(label) {
  const match = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?:\s*\([월화수목금토일]\))?$/.exec(label || "");
  const date = match
    ? [match[1], match[2].padStart(2, "0"), match[3].padStart(2, "0")].join("-")
    : label;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return "";
  const midnight = Date.parse(`${date}T00:00:00+09:00`);
  return Number.isFinite(midnight) && koreanDay(midnight) === date ? date : "";
}

export function roundEnd(event, date = eventDate(event.dateLabel)) {
  if (event.eventEndAt) {
    const explicit = event.eventEndAt;
    return typeof explicit === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(explicit) ? Date.parse(explicit) : NaN;
  }
  const time = /(?:^|·\s*)((?:[01]\d|2[0-3]):[0-5]\d)\s*종료$/.exec(event.time || "")?.[1];
  return date && time ? Date.parse(`${date}T${time}:00+09:00`) : NaN;
}

export function isExampleRound(event) {
  return event.notice === "지난 회차 · 예시 데이터";
}

export function roundLabel(event) {
  const match = quarterPattern.exec(event.id || "");
  return match ? `${match[1]}년 ${match[2]}분기` : event.quarter;
}

export function automaticArchiveRecord(event, now = Date.now()) {
  if (!quarterPattern.test(event.id || "") || isExampleRound(event) || event.excludeFromHistory ||
      !["open", "closed"].includes(event.status)) return null;

  const date = eventDate(event.dateLabel);
  const end = roundEnd(event, date);
  if (!(end <= now)) return null;

  return {
    id: event.id,
    date: date || koreanDay(end),
    title: `${roundLabel(event)} Networking Day`,
    venue: event.venue || "",
    summary: "건국대학교 컴퓨터공학과 선후배 모임입니다.",
    highlights: [],
    learning: "",
  };
}

export function mergeArchiveRecords(savedRecords, events, now = Date.now()) {
  const savedIds = new Set(savedRecords.map((record) => record.id));
  const usedSequences = new Set(savedRecords.map((record) => Number(record.sequence)));
  const automatic = events
    .filter((event) => !savedIds.has(event.id))
    .map((event) => automaticArchiveRecord(event, now))
    .filter(Boolean);
  const records = [...savedRecords, ...automatic].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let sequence = 0;
  for (const record of records) {
    if (savedIds.has(record.id)) {
      sequence = Math.max(sequence, Number(record.sequence) || 0);
      continue;
    }
    do { sequence += 1; } while (usedSequences.has(sequence));
    record.sequence = sequence;
  }
  return records;
}

export function scheduledRounds(events, savedRecords, now = Date.now()) {
  const savedIds = new Set(savedRecords.map((record) => record.id));
  return events.filter((event) => !isExampleRound(event) && !savedIds.has(event.id) && !(roundEnd(event) <= now));
}

export function publicRegistrationCount(documentData) {
  const raw = documentData?.fields?.count?.integerValue;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return null;
  const count = Number(raw);
  return Number.isSafeInteger(count) ? count : null;
}
