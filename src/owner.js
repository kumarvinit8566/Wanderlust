import { available } from "./inventory.js";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { bookingRecords } from "./bookings.js";

export const lifetime = 30 * 60 * 1000;
export async function passwordHash(
  password,
  salt = randomBytes(16).toString("hex"),
) {
  const hash = await promisify(scrypt)(password, salt, 64);
  return salt + "." + hash.toString("hex");
}
function ownerEmail() {
  return process.env.OWNER_EMAIL?.trim().toLowerCase();
}
function fingerprint() {
  return createHash("sha256")
    .update(JSON.stringify([ownerEmail(), process.env.OWNER_HASH]))
    .digest("hex");
}
export async function authenticateOwner(input) {
  const stored = process.env.OWNER_HASH;
  if (!ownerEmail() || !/^[a-f0-9]{32}\.[a-f0-9]{128}$/.test(stored || ""))
    throw Object.assign(Error("Owner login is not configured."), {
      status: 503,
    });
  const password = input?.password;
  if (
    typeof input?.username !== "string" ||
    input.username.trim().toLowerCase() !== ownerEmail() ||
    typeof password !== "string" ||
    password.length > 128 ||
    !timingSafeEqual(
      Buffer.from(stored),
      Buffer.from(await passwordHash(password, stored.split(".")[0])),
    )
  )
    throw Object.assign(Error("Invalid owner credentials."), { status: 401 });
  return { expires: Date.now() + lifetime, version: fingerprint() };
}
export function requireOwner(session) {
  if (
    !process.env.OWNER_HASH ||
    !session ||
    session.expires <= Date.now() ||
    session.version !== fingerprint()
  )
    throw Object.assign(Error("Owner login required."), { status: 403 });
}
export function dashboard(accounts, stays, db, expires) {
  const names = new Map(accounts.map((u) => [String(u._id), u.name]));
  const properties = new Map(stays.map((s) => [String(s._id), s.title]));
  const bookings = bookingRecords(db).map((b) => ({
    ...b,
    guest: names.get(b.user_id) || "Unknown user",
  }));
  const users = accounts.map((u) => ({
    id: String(u._id),
    name: u.name,
    status: u.isOwner ? "Owner" : u.suspended ? "Suspended" : "Active",
    email: u.email || "Not recorded",
    saved: u.saved.filter((id) => properties.has(id)).length,
    bookings: bookings.filter((b) => b.user_id === String(u._id)).length,
  }));
  const wishlists = accounts.flatMap((u) =>
    u.saved
      .filter((id) => properties.has(id))
      .map((id) => ({
        user: u.name,
        user_id: String(u._id),
        property: properties.get(id) || "Removed listing",
        property_id: id,
      })),
  );
  const now = Date.now();
  const start = new Date(now).toISOString().slice(0, 10),
    end = new Date(now + 86400000).toISOString().slice(0, 10);
  const listings = stays.map((s) => ({
    id: String(s._id),
    title: s.title,
    image: s.image,
    images: s.images,
    roomCount: s.roomCount ?? 1,
    available: available(s, start, end),
    host: s.host,
    owner: s.owner,
    place: s.place,
    category: s.category,
    capacity: s.capacity,
    price: s.price,
    description: s.description,
  }));
  const reviews = stays.flatMap((s) =>
    s.reviews.map((r) => ({
      id: String(r._id),
      user: r.name,
      user_id: r.author,
      listing: s.title,
      property_id: String(s._id),
      stars: r.stars,
      comment: r.comment,
    })),
  );
  return { expires, users, bookings, listings, reviews, wishlists };
}

export async function ownerFromLogin(email, password) {
  if (!ownerEmail() || email !== ownerEmail() || !process.env.OWNER_HASH)
    return null;
  try {
    return await authenticateOwner({ username: email, password });
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function accountPatch(body) {
  if (
    body?.action === "rename" &&
    typeof body.name === "string" &&
    body.name.trim() &&
    body.name.trim().length <= 40
  )
    return { name: body.name.trim() };
  if (body?.action === "suspend" || body?.action === "restore")
    return {
      suspended: body.action === "suspend",
      sessionVersion: randomBytes(16).toString("hex"),
    };
  throw Object.assign(
    Error("Choose a valid action or enter a name of up to 40 characters."),
    { status: 400 },
  );
}
