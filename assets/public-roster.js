import { maskParticipantName, participantKey, participationTier, summarizeParticipation } from "./participation.js";

export const rosterConsentVersion = "2026-11-27-v1";
export const rosterEventId = /^\d{4}-Q[1-4]$/;

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function rosterRowId(registrationId) {
  return sha256(registrationId);
}

export async function rosterConsent(eventId, registrationId, phone, allowed) {
  return {
    registrationId,
    eventId,
    allowed,
    proof: await sha256(registrationId + ":" + phone),
    version: rosterConsentVersion,
  };
}

export function rosterMembership(client, eventId, rowId) {
  return client.doc(client.db, "publicRosters", eventId, "visibleRosterMembers", rowId);
}

export function rosterRank(client, eventId, rowId) {
  return client.doc(client.db, "rosterRanks", eventId, "rankedRosterRows", rowId);
}

export async function rankRosterRows(registrations) {
  const rankings = summarizeParticipation(registrations);
  const byEvent = new Map();
  for (const registration of registrations) {
    if (registration.status !== "confirmed" || !rosterEventId.test(registration.eventId)) continue;
    const maskedName = maskParticipantName(registration.name);
    if (!maskedName || !/^[a-f0-9]{32}$/.test(registration.id)) continue;
    const key = participantKey(registration);
    const { count } = rankings.get(key);
    if (!byEvent.has(registration.eventId)) byEvent.set(registration.eventId, []);
    byEvent.get(registration.eventId).push({ registrationId: registration.id, key, count, maskedName });
  }
  return Promise.all([...byEvent].flatMap(([eventId, rows]) => {
    const orderByParticipant = new Map();
    rows.sort((a, b) => b.count - a.count || a.maskedName.localeCompare(b.maskedName, "ko") || a.registrationId.localeCompare(b.registrationId));
    return rows.map(async ({ registrationId, key, count, maskedName }) => {
      if (!orderByParticipant.has(key)) orderByParticipant.set(key, orderByParticipant.size + 1);
      return {
        eventId,
        rowId: await rosterRowId(registrationId),
        data: { maskedName, tier: participationTier(count).label, order: orderByParticipant.get(key) },
      };
    });
  }));
}
