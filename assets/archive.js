const koreaOffset = 9 * 60 * 60 * 1000;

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

function scheduledEnd(event, date) {
  if (event.eventEndAt) {
    const explicit = event.eventEndAt;
    if (typeof explicit !== "string") return NaN;
    const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(explicit);
    return match && eventDate(match[1]) ? Date.parse(explicit) : NaN;
  }
  const time = /(?:^|·\s*)((?:[01]\d|2[0-3]):[0-5]\d)\s*종료$/.exec(event.time || "")?.[1];
  return date && time ? Date.parse(`${date}T${time}:00+09:00`) : NaN;
}

export function archiveEndMillis(event) {
  if (!/^\d{4}-Q[1-4]$/.test(event.id || "") || event.excludeFromHistory || !["open", "closed"].includes(event.status)) return NaN;
  return scheduledEnd(event, eventDate(event.dateLabel));
}

export function automaticArchiveRecord(event, now = Date.now()) {
  const end = archiveEndMillis(event);
  if (!Number.isFinite(end) || now < end) return null;
  const [year, quarter] = event.id.split("-Q");
  const date = eventDate(event.dateLabel);

  return {
    id: event.id,
    date: date || koreanDay(end),
    title: `${year}년 ${quarter}분기 Networking Day`,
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

export function mergeSavedArchive(bundled, managed) {
  const byId = new Map(bundled.map((record) => [record.id, record]));
  for (const record of managed) byId.set(record.id, record);
  return [...byId.values()];
}

export function recordedAttendance(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 ? count : null;
}
