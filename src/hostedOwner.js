import { requireOwner, dashboard, accountPatch } from "./owner.js";
import { openDatabase, readCatalog, syncRentals } from "./bookings.js";
export async function hostedOwner(store, key, seed, session, reply) {
  requireOwner(session);
  const users = [];
  const blobs = (await store.list()).blobs.filter(
    ({ key }) => key.startsWith("accounts/") || key === "profiles/owner",
  );
  for (let i = 0; i < blobs.length; i += 12) {
    const group = await Promise.all(
      blobs.slice(i, i + 12).map(({ key }) => store.get(key, { type: "json" })),
    );
    for (const [index, u] of group.entries())
      if (u)
        users.push({
          _id: u._id,
          suspended: u.suspended,
          isOwner: blobs[i + index].key === "profiles/owner",
          name: u.name,
          email: u.email,
          saved: u.saved,
        });
  }
  const bytes = await store.get(key, { type: "arrayBuffer" });
  const db = await openDatabase(bytes);
  try {
    if (!bytes)
      syncRentals(
        db,
        (await store.get("catalog", { type: "json" })) ?? seed(),
        true,
      );
    return reply(dashboard(users, readCatalog(db), db, session.expires));
  } finally {
    db.close();
  }
}

export async function changeAccount(store, session, id, body) {
  requireOwner(session);
  const changes = accountPatch(body);
  const { blobs } = await store.list();
  for (const { key } of blobs) {
    if (!key.startsWith("accounts/")) continue;
    const entry = await store.getWithMetadata(key, { type: "json" });
    if (!entry || entry.data._id !== id) continue;
    const result = await store.setJSON(
      key,
      { ...entry.data, ...changes },
      { onlyIfMatch: entry.etag },
    );
    if (!result.modified)
      throw Object.assign(Error("Account changed. Refresh before retrying."), {
        status: 409,
      });
    return;
  }
  throw Object.assign(Error("Account not found or protected."), {
    status: 404,
  });
}
