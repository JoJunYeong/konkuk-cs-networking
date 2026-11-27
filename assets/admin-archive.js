const koreaOffset = 9 * 60 * 60 * 1000;
const photoLimit = 180 * 1024;
const photoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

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
    return typeof explicit === "string" && /(?:Z|[+-]\d{2}:\d{2})$/.test(explicit) ? Date.parse(explicit) : NaN;
  }
  const time = /(?:^|·\s*)((?:[01]\d|2[0-3]):[0-5]\d)\s*종료$/.exec(event.time || "")?.[1];
  return date && time ? Date.parse(`${date}T${time}:00+09:00`) : NaN;
}

export function automaticArchiveRecord(event, now = Date.now()) {
  const quarter = /^(\d{4})-Q([1-4])$/.exec(event.id || "");
  if (!quarter || event.excludeFromHistory || !["open", "closed"].includes(event.status)) return null;

  const date = eventDate(event.dateLabel);
  const end = scheduledEnd(event, date);
  if (!Number.isFinite(end) || now < end) return null;

  return {
    id: event.id,
    date: date || koreanDay(end),
    title: `${quarter[1]}년 ${quarter[2]}분기 Networking Day`,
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

export async function prepareArchivePhoto(file) {
  if (!photoTypes.has(file.type) || file.size > 20 * 1024 * 1024) {
    throw new Error("20MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.");
  }

  let image;
  try {
    image = await createImageBitmap(file);
  } catch (_error) {
    throw new Error("사진을 열지 못했습니다. 이미지 파일을 확인해 주세요.");
  }

  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    for (const [limit, quality] of [[1440, 0.82], [1120, 0.78], [840, 0.74], [600, 0.68]]) {
      const scale = Math.min(1, limit / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const photo = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (photo && photo.size <= photoLimit) return photo;
    }
    throw new Error("사진을 저장할 크기로 줄이지 못했습니다. 더 작은 사진을 선택해 주세요.");
  } finally {
    image.close();
  }
}
