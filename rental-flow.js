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
  await admin(
    "admin/login",
    { username: "owner@example.test", password: "wrong" },
    "POST",
    401,
  );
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
  await homepage("admin");
  await homepage("admin/logout", {});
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
  await host("admin", undefined, "GET", 403);
  await admin("admin/login", {
    username: "owner@example.test",
    password: secret,
  });
  const report = await admin("admin");
  await browser()(
    "admin/login",
    { username: "owner", password: secret },
    "POST",
    401,
  );
  assert.equal(report.users.length, 2);
  assert.ok(report.users.some((u) => u.email === "guest@example.test"));
  assert.equal(report.bookings.length, 2);
  assert.equal(report.bookings.filter((b) => b.cancelled_at).length, 1);
  assert.doesNotMatch(
    JSON.stringify(report),
    /"(salt|digest|hash|password|token|session|cloudId)":/,
  );
  await admin("admin/logout", {});
  await admin("admin", undefined, "GET", 403);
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
  await guest(path + "/book/" + booking._id, {}, "DELETE");
  await host(path, {}, "DELETE");
  assert.ok(!(await guest("data")).listings.some((x) => x._id === stay._id));
  assert.equal((await fetch(base + stay.image)).status, 404);
}
