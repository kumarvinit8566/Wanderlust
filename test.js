import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
const db = "wanderlust_test_" + randomUUID();
Object.assign(process.env, {
  MONGO_URI: "mongodb://127.0.0.1:27017/" + db,
  PORT: "0",
  NO_SEED: "1",
  CLOUDINARY_URL: "",
});
const { server } = await import("./server.js");
if (!server.listening) await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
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
test("Host and guest rental lifecycle", async (t) => {
  t.after(async () => {
    server.close();
    if (mongoose.connection.name === db)
      await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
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
  assert.equal(await listing(), undefined);
  assert.equal((await fetch(base + stay.image)).status, 404);
});
