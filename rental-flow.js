import { passwordHash } from "./src/owner.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
export async function rentalFlow(base, fetch = globalThis.fetch) {
  function browser() {
    let cookie = "";
    return async (path, body, method = "POST", status = 200) => {
      const form = body instanceof FormData;
      const res = await fetch(base + "/api/" + path, {
        method: body === undefined ? "GET" : method,
        headers: {
          cookie,
          ...(form ? {} : { "Content-Type": "application/json" }),
        },
        body: form ? body : JSON.stringify(body),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
      const result = await res.json();
      if (status === null) return res.status;
      assert.equal(res.status, status, path + " " + JSON.stringify(result));
      return result;
    };
  }
  const secret = randomUUID();
  process.env.OWNER_EMAIL = "owner@example.test";
  process.env.OWNER_HASH = await passwordHash(secret);
  const admin = browser();
  await admin("admin", undefined, "GET", 403);
  const homepage = browser();
  await homepage(
    "login",
    { email: "owner@example.test", password: "wrong-password" },
    "POST",
    401,
  );
  await homepage("admin", undefined, "GET", 403);
  assert.equal(
    (await homepage("login", { email: "OWNER@example.test", password: secret }))
      .dashboard,
    true,
  );
  const ownerData = await homepage("data");
  assert.equal(ownerData.user.isOwner, true);
  assert.equal(ownerData.user.name, "Owner");
  await homepage("admin");
  await homepage("logout", {});
  assert.equal((await homepage("data")).user, null);
  await homepage("admin", undefined, "GET", 403);
  const host = browser(),
    guest = browser();
  const account = {
    name: "Host",
    email: "host@example.test",
    password: randomUUID(),
  };
  await host("signup", account);
  await host("logout", {});
  await host("login", account);
  await guest("signup", {
    ...account,
    email: "guest@example.test",
    name: "Guest",
  });
  const trip = {
    name: "Example Hotel",
    place: "Mumbai",
    start: "2099-01-01",
    end: "2099-01-04",
    guests: 2,
    index: 1,
    total: 1,
  };
  await browser()("trips", trip, "POST", 401);
  const receipt = await guest("trips", trip);
  await guest("trips", trip, "POST", 409);
  assert.equal((await guest("data")).trips[0].id, receipt.id);
  assert.ok((await guest("data")).trips[0].total > 1);
  assert.deepEqual((await host("data")).trips, []);
  await host("trips/" + receipt.id, {}, "DELETE", 404);
  await guest("trips/" + receipt.id, {}, "DELETE");
  assert.ok((await guest("data")).trips[0].cancelled_at);
  await guest("trips", trip);
  assert.equal((await host("data")).user.isOwner, false);
  await host("admin", undefined, "GET", 403);
  await admin("login", {
    email: "owner@example.test",
    password: secret,
  });
  const report = await admin("admin");
  assert.equal(report.users.length, 3);
  assert.ok(report.users.some((u) => u.email === "guest@example.test"));
  assert.equal(report.bookings.length, 2);
  assert.equal(report.bookings.filter((b) => b.cancelled_at).length, 1);
  assert.doesNotMatch(
    JSON.stringify(report),
    /"(salt|digest|hash|password|token|session|cloudId)":/,
  );

  const guestId = report.users.find((u) => u.email === "guest@example.test").id;
  const ownerId = report.users.find((u) => u.status === "Owner").id;
  const manage = "admin/users/" + guestId;
  await host(manage, { action: "suspend" }, "POST", 403);
  await admin("admin/users/" + ownerId, { action: "suspend" }, "POST", 404);
  await admin(manage, { action: "rename", name: "Updated Guest" });
  assert.equal((await guest("data")).user.name, "Updated Guest");
  const current = report.bookings.find((b) => !b.cancelled_at);
  await admin("trips/" + current.id, {}, "DELETE");
  assert.ok((await guest("data")).trips.every((b) => b.cancelled_at));
  await admin(manage, { action: "suspend" });
  assert.equal((await guest("data")).user, null);
  const credentials = {
    email: "guest@example.test",
    password: account.password,
  };
  await guest("login", credentials, "POST", 403);
  await admin(manage, { action: "restore" });
  assert.equal((await guest("data")).user, null);
  await guest("login", credentials);

  const fields = {
    title: "Test cabin",
    place: "India",
    category: "Cabins",
    capacity: 3,
    description: "By the lake",
    price: 100,
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append(
    "photo",
    new Blob([await readFile("public/photos/22.jpg")]),
    "photo.jpg",
  );
  await host("stays", form);
  const listing = async () => (await guest("data")).listings[0];
  const stay = await listing(),
    path = "stays/" + stay._id;
  assert.equal((await fetch(base + stay.image)).status, 200);
  await guest(path, fields, "PUT", 403);
  await guest(path, {}, "DELETE", 403);
  await host(path, { ...fields, price: 250 }, "PUT");
  assert.equal((await listing()).price, 250);
  await admin(path, { ...fields, title: "Owner update", price: 250 }, "PUT");
  assert.equal((await listing()).title, "Owner update");
  await guest(path + "/save", { saved: true });
  assert.deepEqual((await guest("data")).user.saved, [stay._id]);
  await guest(path + "/reviews", { stars: 5, comment: "Excellent" });
  await guest(
    path + "/reviews/" + (await listing()).reviews[0]._id,
    {},
    "DELETE",
  );
  assert.equal((await listing()).reviews.length, 0);
  const dates = { start: "2099-05-01", end: "2099-05-03", guests: 2 };
  const book = () => guest(path + "/book", dates, "POST", null);
  assert.deepEqual((await Promise.all([book(), book()])).sort(), [200, 409]);
  const booking = (await listing()).bookings[0];
  assert.equal(booking.total, 500);
  await host(path, {}, "DELETE", 409);
  await admin(path, {}, "DELETE", 409);
  await host(path + "/book/" + booking._id, {}, "DELETE", 404);
  await admin(path + "/book/" + booking._id, {}, "DELETE");
  assert.equal((await listing()).bookings.length, 0);
  assert.ok(
    (await admin("admin")).bookings.find((b) => b.id === booking._id)
      .cancelled_at,
  );
  await admin(path, {}, "DELETE");

  const hotel = {
    ...fields,
    title: "Demo Hotel",
    category: "Hotels",
    roomCount: 3,
    capacity: 2,
    price: 1200,
  };
  const upload = new FormData();
  for (const [k, v] of Object.entries(hotel)) upload.append(k, v);
  for (const n of [22, 21])
    upload.append(
      "photo",
      new Blob([await readFile("public/photos/" + n + ".jpg")]),
      n + ".jpg",
    );
  await host("stays", upload, "POST", 403);
  await admin("stays", upload);
  const property = await listing();
  assert.equal(property.images.length, 2);
  for (const photo of property.images)
    assert.equal((await fetch(base + photo)).status, 200);
  const hotelPath = "stays/" + property._id;
  await guest(hotelPath + "/book", { ...dates, guests: 3, rooms: 2 });
  const first = (await listing()).bookings[0];
  assert.equal(first.total, 4800);
  assert.equal(first.rooms, 2);
  await host(hotelPath + "/book", { ...dates, rooms: 1 });
  await guest(hotelPath + "/book", dates, "POST", 409);
  await admin(hotelPath, { ...hotel, roomCount: 2 }, "PUT", 409);
  await admin(hotelPath + "/book/" + first._id, {}, "DELETE");
  await guest(hotelPath + "/book", { ...dates, rooms: 2 });
  await guest(hotelPath + "/book", {
    ...dates,
    start: dates.end,
    end: "2099-05-04",
    guests: 3,
    rooms: 3,
  });
  for (const row of (await admin("admin")).bookings.filter(
    (b) => b.property_id === property._id && !b.cancelled_at,
  ))
    await admin(hotelPath + "/book/" + row.id, {}, "DELETE");
  await admin(hotelPath, { ...hotel, roomCount: 0 }, "PUT");
  await guest(hotelPath + "/book", dates, "POST", 409);
  await admin(hotelPath, {}, "DELETE");
  for (const photo of property.images)
    assert.equal((await fetch(base + photo)).status, 404);
  await admin("logout", {});
  await admin("admin", undefined, "GET", 403);
  assert.ok(!(await guest("data")).listings.some((x) => x._id === stay._id));
  assert.equal((await fetch(base + stay.image)).status, 404);
}
