import init from "sql.js/dist/sql-wasm-inline.js";
import { randomUUID } from "node:crypto";
import { preview } from "./preview.js";

const engine = init();
export async function openDatabase(bytes) {
  const SQL = await engine;
  const db = new SQL.Database(bytes ? new Uint8Array(bytes) : undefined);
  db.run(`CREATE TABLE IF NOT EXISTS bookings (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('hotel','rental')),
 property_id TEXT NOT NULL, name TEXT NOT NULL, place TEXT NOT NULL, image TEXT NOT NULL,
 check_in TEXT NOT NULL, check_out TEXT NOT NULL CHECK(check_out>check_in),
 guests INTEGER NOT NULL CHECK(guests>0), rooms INTEGER NOT NULL CHECK(rooms>0),
 total_inr INTEGER NOT NULL CHECK(total_inr>=0),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, cancelled_at TEXT
 );
 CREATE INDEX IF NOT EXISTS by_guest ON bookings(user_id,kind,check_in);
 CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY, content TEXT NOT NULL);`);
  return db;
}
function rows(db, sql, args = []) {
  const statement = db.prepare(sql);
  try {
    statement.bind(args);
    const result = [];
    while (statement.step()) result.push(statement.getAsObject());
    return result;
  } finally {
    statement.free();
  }
}
function requireInput(ok, message, status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
export function hotelTrips(db, uid) {
  if (!uid) return [];
  return rows(
    db,
    `SELECT id, name, place, image, check_in AS start, check_out AS end,
 guests,rooms,total_inr AS total,created_at,cancelled_at FROM bookings
 WHERE user_id=? AND kind='hotel' ORDER BY cancelled_at IS NOT NULL,check_in DESC`,
    [uid],
  );
}
export function changeTrip(db, uid, method, id, body, admin = false) {
  requireInput(uid, "Log in first.", 401);
  if (method === "DELETE") {
    db.run(
      "UPDATE bookings SET cancelled_at=CURRENT_TIMESTAMP WHERE kind='hotel' AND id=? AND (user_id=? OR ?=1) AND check_out>date('now') AND cancelled_at IS NULL",
      [id, uid, admin ? 1 : 0],
    );
    requireInput(db.getRowsModified() === 1, "Booking not found.", 404);
    return { id };
  }
  requireInput(method === "POST" && !id, "Unknown route.", 404);
  const { name, place, start, end, guests, index } = body;
  requireInput(
    [name, place].every(
      (v) => typeof v === "string" && v.trim() && v.length <= 250,
    ),
    "Invalid hotel.",
  );
  requireInput(
    [start, end].every(
      (d) =>
        typeof d === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().startsWith(d),
    ) &&
      start >= new Date().toISOString().slice(0, 10) &&
      start < end &&
      Date.parse(end) - Date.parse(start) <= 90 * 86400000,
    "Check your dates.",
  );
  requireInput(
    Number.isInteger(guests) &&
      guests >= 1 &&
      guests <= 30 &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < 6,
    "Invalid booking details.",
  );
  const quote = preview({ name }, index, { start, end, guests });
  requireInput(quote.canBook, "Too few rooms for this group.", 409);
  const property = JSON.stringify([
    name.trim().toLowerCase(),
    place.trim().toLowerCase(),
  ]);
  const key = randomUUID();
  db.run(
    `INSERT INTO bookings(id,user_id,kind,property_id,name,place,image,check_in,check_out,guests,rooms,total_inr)
 SELECT ?,?,'hotel',?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(
 SELECT 1 FROM bookings WHERE user_id=? AND kind='hotel' AND property_id=? AND cancelled_at IS NULL AND check_in<? AND check_out>?)`,
    [
      key,
      uid,
      property,
      name,
      place,
      quote.image,
      start,
      end,
      guests,
      Math.ceil(guests / 2),
      quote.amount,
      uid,
      property,
      end,
      start,
    ],
  );
  requireInput(
    db.getRowsModified() === 1,
    "You already booked this hotel for those dates. Check Trips.",
    409,
  );
  return { id: key };
}

// Store a full rental snapshot in one transaction. Retain cancelled receipts.
export function syncRentals(db, items, saveCatalog = false) {
  db.run("BEGIN");
  try {
    const active = new Set(
      rows(
        db,
        "SELECT id FROM bookings WHERE kind='rental' AND cancelled_at IS NULL",
      ).map((r) => r.id),
    );
    for (const s of items)
      for (const b of s.bookings) {
        if (active.delete(String(b._id))) continue;
        db.run(
          `INSERT INTO bookings(id,user_id,kind,property_id,name,place,image,check_in,check_out,guests,rooms,total_inr)
 VALUES(?,?,'rental',?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET cancelled_at=NULL`,
          [
            String(b._id),
            String(b.user),
            String(s._id),
            s.title,
            s.place,
            s.image,
            b.start,
            b.end,
            b.guests,
            b.rooms || 1,
            b.total,
          ],
        );
      }
    for (const id of active)
      db.run("UPDATE bookings SET cancelled_at=CURRENT_TIMESTAMP WHERE id=?", [
        id,
      ]);
    if (saveCatalog)
      db.run("INSERT OR REPLACE INTO catalog VALUES(1,?)", [
        JSON.stringify(items.map(({ bookings, ...s }) => s)),
      ]);
    db.run("COMMIT");
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
}
export function readCatalog(db) {
  const entry = rows(db, "SELECT content FROM catalog WHERE id=1")[0];
  if (!entry) return null;
  const items = JSON.parse(entry.content);
  const listings = new Map(
    items.map((s) => [s._id, Object.assign(s, { bookings: [] })]),
  );
  for (const { property_id, ...b } of rows(
    db,
    `SELECT property_id,id AS _id,user_id AS user,check_in AS start,check_out AS end,guests,rooms,total_inr AS total FROM bookings WHERE kind='rental' AND cancelled_at IS NULL`,
  )) {
    listings.get(property_id)?.bookings.push(b);
  }
  return items;
}

export function bookingRecords(db) {
  return rows(
    db,
    "SELECT id,user_id,kind,property_id,name,place,check_in,check_out,guests,rooms,total_inr,created_at,cancelled_at FROM bookings ORDER BY created_at DESC",
  );
}
