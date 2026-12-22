import { createHash, randomUUID } from "node:crypto";
import {
  authenticateOwner,
  requireOwner,
  dashboard,
  lifetime,
} from "./owner.js";
import { openDatabase, readCatalog, syncRentals } from "./bookings.js";

const tokenKey = (token) =>
  "owners/" + createHash("sha256").update(token).digest("hex");
const cookie = "; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=";
export async function ownerCookie(store, session, token) {
  const next = randomUUID();
  await store.setJSON(tokenKey(next), session);
  if (token) await store.delete(tokenKey(token));
  return "wl_owner=" + next + cookie + lifetime / 1000;
}
export async function hostedOwner(req, store, key, seed) {
  const url = new URL(req.url);
  const headers = { "Cache-Control": "private, no-store" };
  const reply = (data) => Response.json(data, { headers });
  const token = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)wl_owner=([a-f0-9-]{36})/)?.[1];
  if (req.method === "POST") {
    if (
      (req.headers.has("origin") && req.headers.get("origin") !== url.origin) ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      return Response.json({ error: "Invalid request." }, { status: 403 });
    if (url.pathname === "/api/admin/logout") {
      if (token) await store.delete(tokenKey(token));
      headers["Set-Cookie"] = "wl_owner=" + cookie + "0";
      return reply({});
    }
    if (url.pathname === "/api/admin/login") {
      const session = await authenticateOwner(await req.json());
      headers["Set-Cookie"] = await ownerCookie(store, session, token);
      return reply({});
    }
  }
  if (req.method !== "GET" || url.pathname !== "/api/admin")
    return new Response(null, { status: 404 });
  const session = token && (await store.get(tokenKey(token), { type: "json" }));
  requireOwner(session);
  const users = [];
  const blobs = (await store.list()).blobs.filter(({ key }) =>
    key.startsWith("accounts/"),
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
