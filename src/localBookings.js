import { dashboard } from "./owner.js";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import {
  openDatabase,
  changeTrip,
  syncRentals,
  hotelTrips,
} from "./bookings.js";

export async function localBookings(Stay) {
  const file = process.env.BOOKING_FILE || "bookings.sqlite";
  const db = await openDatabase(
    file !== ":memory:" && existsSync(file) ? readFileSync(file) : undefined,
  );
  function persist() {
    if (file === ":memory:") return;
    writeFileSync(file + ".tmp", db.export(), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  }
  let queue = Promise.resolve();
  function reconcile() {
    queue = queue
      .catch(() => {})
      .then(async () => {
        const rentals = await Stay.find({
          "bookings.0": { $exists: true },
        }).lean();
        syncRentals(db, rentals);
        persist();
      });
    return queue;
  }
  await reconcile();
  return {
    reconcile,
    report: (users, listings, expires) =>
      dashboard(users, listings, db, expires),
    list: (uid) => hotelTrips(db, uid),
    change(req, res) {
      const result = changeTrip(
        db,
        req.session.uid,
        req.method,
        req.params.id,
        req.body,
        !!req.session.owner,
      );
      persist();
      res.json(result);
    },
  };
}
