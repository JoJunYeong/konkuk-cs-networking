import { rankRosterRows, rosterMembership, rosterRank } from "./public-roster.js";

const versionRef = (client) => client.doc(client.db, "rosterState", "version");
const versionOf = (snapshot) => snapshot.data()?.updatedAt?.valueOf();

export function readRosterVersion(client) {
  return client.getDocFromServer(versionRef(client));
}

export function markRosterChanged(client, transaction) {
  transaction.set(versionRef(client), { updatedAt: client.serverTimestamp() });
}

async function applyChanges(client, version, changes, limit, write) {
  for (let start = 0; start < changes.length; start += limit) {
    const chunk = changes.slice(start, start + limit);
    await client.runTransaction(client.db, async (transaction) => {
      if (versionOf(await transaction.get(version.ref)) !== versionOf(version)) {
        throw new Error("참가 상태가 바뀌었습니다. 신청자 명단을 새로고침해 주세요.");
      }
      await write(transaction, chunk);
    });
  }
}

export async function syncPublicRosters(client, registrations, version) {
  const { db, collection, collectionGroup, doc, getDocsFromServer } = client;
  const [rows, ranks, members, consents] = await Promise.all([
    rankRosterRows(registrations),
    getDocsFromServer(collectionGroup(db, "rankedRosterRows")),
    getDocsFromServer(collectionGroup(db, "visibleRosterMembers")),
    getDocsFromServer(collection(db, "rosterConsents")),
  ]);

  const desired = new Map(rows.map(({ eventId, rowId, data }) => {
    const ref = rosterRank(client, eventId, rowId);
    return [ref.path, { ref, data }];
  }));
  const existing = new Map(ranks.docs.map((snapshot) => [snapshot.ref.path, snapshot]));
  const changes = [...desired.values()].filter(({ ref, data }) => {
    const saved = existing.get(ref.path)?.data();
    return !saved || saved.maskedName !== data.maskedName || saved.tier !== data.tier || saved.order !== data.order;
  });
  changes.push(...ranks.docs.filter(({ ref }) => !desired.has(ref.path)).map(({ ref }) => ({ ref })));

  await applyChanges(client, version, changes, 200, (transaction, chunk) => {
    for (const { ref, data } of chunk) {
      if (data) transaction.set(ref, data);
      else transaction.delete(ref);
    }
  });

  const membersByPath = new Map(members.docs.map((snapshot) => [snapshot.ref.path, snapshot.ref]));
  const expectedMemberPaths = new Set(rows.map(({ eventId, rowId }) => rosterMembership(client, eventId, rowId).path));
  const staleMembers = [...membersByPath.values()].filter((ref) => !expectedMemberPaths.has(ref.path));
  await applyChanges(client, version, staleMembers, 200, (transaction, chunk) => {
    for (const ref of chunk) transaction.delete(ref);
  });

  const allowed = new Set(consents.docs.filter((snapshot) => snapshot.data().allowed === true).map(({ id }) => id));
  const newMembers = rows.filter(({ eventId, rowId }) => allowed.has(rowId)
    && !membersByPath.has(rosterMembership(client, eventId, rowId).path));

  await applyChanges(client, version, newMembers, 8, async (transaction, chunk) => {
    const current = await Promise.all(chunk.map(({ eventId, rowId }) => transaction.get(doc(db, "rosterConsents", rowId))
      .then((consent) => ({ eventId, rowId, allowed: consent.data()?.allowed }))));
    for (const { eventId, rowId, allowed } of current) {
      if (allowed) transaction.set(rosterMembership(client, eventId, rowId), {});
    }
  });
}
