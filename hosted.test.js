import assert from "node:assert/strict";
import { openDatabase } from "./src/bookings.js";
import { rentalFlow } from "./rental-flow.js";
import test from "node:test";
import { getStore } from "@netlify/blobs";
import { BlobsServer } from "@netlify/blobs/server";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { route } from "./netlify/functions/api.mjs";
test("Hosted rental lifecycle with Netlify Blobs", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "wl-test-"));
  const server = new BlobsServer({ directory });
  const { port } = await server.start();
  t.after(async () => {
    await server.stop();
    await rm(directory, { recursive: true });
  });
  const store = getStore({
    name: "wanderlust",
    siteID: "test",
    token: "test",
    apiURL: "http://127.0.0.1:" + port,
    consistency: "strong",
  });
  await rentalFlow("https://example.org", async (url, opts) => {
    try {
      return await route(new Request(url, opts), store);
    } catch (e) {
      if (!e.status) throw e;
      return Response.json({ error: e.message }, { status: e.status });
    }
  });

  const db = await openDatabase(
    await store.get("wanderlust.sqlite", { type: "arrayBuffer" }),
  );
  try {
    assert.deepEqual(
      db.exec(
        "SELECT kind,COUNT(*),COUNT(cancelled_at) FROM bookings GROUP BY kind ORDER BY kind",
      )[0].values,
      [
        ["hotel", 2, 2],
        ["rental", 1, 1],
      ],
    );
  } finally {
    db.close();
  }
});
