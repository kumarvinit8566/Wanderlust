import { inventory, quote } from "../../src/inventory.js";
import { ownerFromLogin, requireOwner, lifetime } from "../../src/owner.js";

import { hostedOwner, changeAccount } from "../../src/hostedOwner.js";
import {
  openDatabase,
  hotelTrips,
  changeTrip,
  syncRentals,
  readCatalog,
} from "../../src/bookings.js";
import { getStore } from "@netlify/blobs";
import { createHash, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sampleListings, categories } from "../../src/seed.js";

export const config = { path: "/api/*" };
const hash = (s) => createHash("sha256").update(s).digest("hex");
function check(ok, message = "Invalid input.", status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function field(x, max = 80) {
  check(typeof x === "string" && x.trim() && x.trim().length <= max);
  return x.trim();
}
function number(x, max) {
  check(Number.isInteger(+x) && +x > 0 && +x <= max);
  return +x;
}
function seed() {
  return sampleListings().map((s, i) => ({
    ...s,
    _id: "demo-" + i,
    bookings: [],
    reviews: s.reviews.map((r, j) => ({ ...r, _id: "review-" + j })),
  }));
}
export default async function handler(request) {
  try {
    return await route(
      request,
      getStore({ name: "wanderlust-v1", consistency: "strong" }),
    );
  } catch (e) {
    if (!e.status) console.error(e.message);
    return Response.json(
      { error: e.status ? e.message : "Request failed. Please try again." },
      { status: e.status || 500 },
    );
  }
}
const key = "wanderlust.sqlite";
export async function route(req, store) {
  const path = new URL(req.url).pathname;

  if (!/^\/api\/(data|trips|stays)(\/|$)/.test(path)) return handle(req, store);
  const previous = await store.getWithMetadata(key, { type: "arrayBuffer" });
  const db = await openDatabase(previous?.data);
  try {
    if (!previous)
      syncRentals(
        db,
        (await store.get("catalog", { type: "json" })) ?? seed(),
        true,
      );
    const save = () =>
      store.set(
        key,
        db.export(),
        previous ? { onlyIfMatch: previous.etag } : { onlyIfNew: true },
      );
    return await handle(req, store, db, save);
  } finally {
    db.close();
  }
}
async function handle(req, store, db, save) {
  const url = new URL(req.url),
    method = req.method;
  const [op, id, action, sub] = url.pathname.slice(5).split("/");
  const headers = { "Cache-Control": "private, no-store" };
  const reply = (value = {}) => Response.json(value, { headers });
  const read = (key) => store.get(key, { type: "json" });
  const token = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)wl=([a-f0-9-]{36})/)?.[1];
  const sessionKey = token && "sessions/" + hash(token);
  const session = sessionKey && (await read(sessionKey));
  if (op === "admin" && method === "GET" && !id)
    return hostedOwner(store, key, seed, session?.owner, reply);
  let valid = session?.expires > Date.now();
  if (session?.owner) {
    try {
      requireOwner(session.owner);
    } catch {
      valid = false;
    }
  }
  let account = valid ? await read(session.key) : null;
  if (
    account &&
    (account.suspended || account.sessionVersion !== session.sessionVersion)
  )
    account = null;
  const uid = account?._id;
  if (method === "GET" && op === "photo") {
    check(/^[a-f0-9-]{36}$/.test(id));
    const photo = await store.getWithMetadata("photos/" + id, {
      type: "arrayBuffer",
    });
    check(photo, "Photo not found.", 404);
    return new Response(photo.data, {
      headers: {
        "Content-Type": photo.metadata.type,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }
  if (method === "GET" && op === "data") {
    const listings = readCatalog(db);
    for (const s of listings)
      s.bookings = s.bookings.map((b) =>
        uid === b.user
          ? b
          : { start: b.start, end: b.end, rooms: b.rooms || 1 },
      );
    return reply({
      listings,
      trips: hotelTrips(db, uid),
      user: account
        ? {
            _id: uid,
            name: account.name,
            saved: account.saved.filter((id) =>
              listings.some((s) => s._id === id),
            ),
            isOwner: !!session.owner,
          }
        : null,
    });
  }
  check(["POST", "PUT", "DELETE"].includes(method), "Unknown route.", 404);
  const origin = req.headers.get("origin");
  check(!origin || origin === url.origin, "Invalid origin.", 403);
  const isForm = req.headers
    .get("content-type")
    ?.startsWith("multipart/form-data");
  check(
    isForm || req.headers.get("content-type")?.startsWith("application/json"),
  );
  const form = isForm ? await req.formData() : null;
  const b = form ? Object.fromEntries(form) : await req.json();
  const photos = form?.getAll("photo").filter((file) => file.size) || [];
  if (op === "admin" && id === "users" && method === "POST") {
    await changeAccount(store, session?.owner, action, b);
    return reply();
  }
  if (op === "logout") {
    if (sessionKey) await store.delete(sessionKey);
    headers["Set-Cookie"] =
      "wl=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax";
    return reply();
  }
  if (op === "signup" || op === "login") {
    const email = field(b.email, 254).toLowerCase();
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Invalid email address.");
    check(
      typeof b.password === "string" &&
        b.password.length >= 8 &&
        b.password.length <= 128,
      "Use 8–128 characters for your password.",
    );
    if (op === "login" && method === "POST" && !isForm) {
      const owner = await ownerFromLogin(email, b.password);
      if (owner) {
        const profile = "profiles/owner";
        if (!(await read(profile)))
          await store.setJSON(
            profile,
            { _id: randomUUID(), name: "Owner", email, saved: [] },
            { onlyIfNew: true },
          );
        const next = randomUUID();
        await store.setJSON("sessions/" + hash(next), {
          key: profile,
          owner,
          expires: owner.expires,
        });
        if (sessionKey) await store.delete(sessionKey);
        headers["Set-Cookie"] =
          "wl=" +
          next +
          "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" +
          lifetime / 1000;
        return reply({ dashboard: true });
      }
    }
    const key = "accounts/" + hash(email);
    const user = op === "login" ? await read(key) : null;
    const salt = user?.salt || randomUUID();
    const digest = await promisify(scrypt)(b.password, salt, 64);
    if (op === "signup") {
      const result = await store.setJSON(
        key,
        {
          _id: randomUUID(),
          name: field(b.name, 40),
          email,
          salt,
          digest: digest.toString("hex"),
          saved: [],
        },
        { onlyIfNew: true },
      );
      check(result.modified, "Email already registered.", 409);
    } else
      check(
        user && timingSafeEqual(digest, Buffer.from(user.digest, "hex")),
        "Invalid email or password.",
        401,
      );
    check(!user?.suspended, "This account is suspended.", 403);
    if (user && !user.email) {
      const old = await store.getWithMetadata(key, { type: "json" });
      if (old?.data._id === user._id)
        await store.setJSON(
          key,
          { ...old.data, email },
          { onlyIfMatch: old.etag },
        );
    }
    if (sessionKey) await store.delete(sessionKey);
    const next = randomUUID();
    await store.setJSON("sessions/" + hash(next), {
      key,
      expires: Date.now() + 604800000,
      sessionVersion: user?.sessionVersion,
    });
    headers["Set-Cookie"] =
      "wl=" + next + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800";
    return reply();
  }
  check(uid, "Please log in.", 401);
  if (op === "trips") {
    const result = changeTrip(db, uid, method, id, b, !!session.owner);
    check(
      (await save()).modified,
      "Another change was saved first. Refresh and retry.",
      409,
    );
    return reply(result);
  }
  check(op === "stays", "Unknown route.", 404);
  const items = readCatalog(db);
  const stay = items.find((x) => x._id === id);
  check(stay || (!id && method === "POST"), "Stay not found.", 404);
  const today = new Date().toISOString().slice(0, 10);
  let removeImages = [];
  const newKeys = [];
  if (action === "save") {
    const record = await store.getWithMetadata(session.key, { type: "json" });
    const saved = new Set(record.data.saved);
    if (b.saved) saved.add(id);
    else saved.delete(id);
    record.data.saved = [...saved];
    check(
      (
        await store.setJSON(session.key, record.data, {
          onlyIfMatch: record.etag,
        })
      ).modified,
      "Refresh and try again.",
      409,
    );
    return reply();
  } else if (action === "book" || action === "reviews") {
    const booking = action === "book";
    const list = booking ? stay.bookings : stay.reviews;
    if (method === "DELETE") {
      const index = list.findIndex(
        (x) =>
          x._id === sub &&
          (booking
            ? x.end > today && (session.owner || x.user === uid)
            : x.author === uid),
      );
      check(index >= 0, "Item not found.", 404);
      list.splice(index, 1);
    } else {
      check(stay.owner !== uid, "Choose another host’s stay.");
      if (booking) {
        const { start, end } = b;
        check(
          [start, end].every(
            (d) =>
              typeof d === "string" &&
              /^\d{4}-\d\d-\d\d$/.test(d) &&
              Number.isFinite(Date.parse(d)) &&
              new Date(d).toISOString().startsWith(d),
          ) &&
            start >= today &&
            end > start,
          "Check your dates.",
        );
        const guests = number(b.guests, 50);
        list.push({
          _id: randomUUID(),
          user: uid,
          start,
          end,
          guests,
          ...quote(stay, { start, end, guests, rooms: b.rooms }),
        });
      } else {
        check(!list.some((r) => r.author === uid), "Already reviewed.", 409);
        list.push({
          _id: randomUUID(),
          author: uid,
          name: account.name,
          stars: number(b.stars, 5),
          comment: field(b.comment, 500),
        });
      }
    }
  } else {
    check(!action);
    check(
      !stay || session.owner || stay.owner === uid,
      "Only the host can do this.",
      403,
    );
    if (method === "DELETE") {
      check(
        !stay.bookings.some((x) => x.end > today),
        "Upcoming reservations exist.",
        409,
      );
      items.splice(items.indexOf(stay), 1);
      removeImages = stay.images?.length ? stay.images : [stay.image];
    } else {
      const data = {
        title: field(b.title),
        place: field(b.place),
        description: field(b.description, 1500),
        category: field(b.category),
        price: number(b.price, 10000000),
        capacity: number(b.capacity, 50),
      };
      check(categories.includes(data.category));
      inventory(data, b, stay, !!session.owner);
      check(stay || photos.length, "Add a photo.");
      if (photos.length) {
        check(
          photos.length <= 5 &&
            photos.reduce((n, f) => n + f.size, 0) <= 4194304,
          "Choose up to five photos totalling 4 MB or less.",
        );
        const validated = [];
        for (const photo of photos) {
          const bytes = Buffer.from(await photo.arrayBuffer());
          const type =
            bytes.subarray(0, 3).toString("hex") === "ffd8ff"
              ? "image/jpeg"
              : bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
                ? "image/png"
                : bytes.toString("ascii", 0, 4) === "RIFF" &&
                    bytes.toString("ascii", 8, 12) === "WEBP"
                  ? "image/webp"
                  : null;
          check(type, "Choose a JPEG, PNG or WebP photo.");
          validated.push({ bytes, type });
        }
        try {
          for (const { bytes, type } of validated) {
            const id = randomUUID();
            await store.set("photos/" + id, bytes, { metadata: { type } });
            newKeys.push(id);
          }
        } catch (e) {
          await Promise.all(newKeys.map((id) => store.delete("photos/" + id)));
          throw e;
        }
        if (stay)
          removeImages = stay.images?.length ? stay.images : [stay.image];
        data.images = newKeys.map((id) => "/api/photo/" + id);
        data.image = data.images[0];
      }
      if (stay && data.place !== stay.place) {
        data.lat = null;
        data.lng = null;
      }
      if (stay) Object.assign(stay, data);
      else
        items.unshift({
          ...data,
          _id: randomUUID(),
          owner: uid,
          host: account.name,
          reviews: [],
          bookings: [],
        });
    }
  }
  syncRentals(db, items, true);
  const result = await save();
  if (!result.modified)
    await Promise.all(newKeys.map((id) => store.delete("photos/" + id)));
  check(
    result.modified,
    "Another visitor updated a stay. Refresh and try again.",
    409,
  );
  for (const removeImage of removeImages)
    if (removeImage?.startsWith("/api/photo/"))
      await store.delete("photos/" + removeImage.split("/").pop());
  return reply();
}
