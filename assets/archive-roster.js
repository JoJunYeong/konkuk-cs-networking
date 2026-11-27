import { isParticipationTierLabel, maskParticipantName } from "./participation.js?v=20261127-archive-rank";

const fullName = /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u;
const maskedName = /^(?:\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*[ ’'-]?)?\*$/u;

function validRow(row) {
  return typeof row?.maskedName === "string" && row.maskedName.length <= 120 &&
    maskedName.test(row.maskedName) && isParticipationTierLabel(row.tier);
}

export function publicArchiveRoster(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter(validRow).map(({ maskedName, tier }) => ({ maskedName, tier }));
}

export function parseArchiveRoster(input) {
  const rows = [];
  for (const [index, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const [name, tier, ...extra] = line.split("\t").map((value) => value.trim());
    const safeName = name.length <= 120 && fullName.test(name) ? maskParticipantName(name) : name;
    const row = { maskedName: safeName, tier };
    if (extra.length || !validRow(row)) {
      throw new Error(`공개 명단 ${index + 1}번째 줄의 이름과 랭크를 확인해 주세요.`);
    }
    rows.push(row);
  }
  if (rows.length > 999) throw new Error("공개 명단은 회차당 999명까지 입력할 수 있습니다.");
  return rows;
}
