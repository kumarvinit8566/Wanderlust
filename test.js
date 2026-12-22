import { rentalFlow } from "./rental-flow.js";
import test from "node:test";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
const db = "wanderlust_test_" + randomUUID();
Object.assign(process.env, {
  MONGO_URI: "mongodb://127.0.0.1:27017/" + db,
  PORT: "0",
  NO_SEED: "1",
  BOOKING_FILE: ":memory:",
  CLOUDINARY_URL: "",
});
const { server } = await import("./server.js");
if (!server.listening) await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
test("Host and guest rental lifecycle", async (t) => {
  t.after(async () => {
    server.close();
    if (mongoose.connection.name === db)
      await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  await rentalFlow(base);
});
