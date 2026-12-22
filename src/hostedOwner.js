import { requireOwner, dashboard } from "./owner.js";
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
    for (const u of group)
      if (u)
        users.push({
          _id: u._id,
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
