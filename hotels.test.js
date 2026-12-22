import test from "node:test";
import assert from "node:assert/strict";
import { hotels } from "./src/hotels.js";
test("Online results require a source and use Photon during quota errors", async (t) => {
  process.env.GEMINI_API_KEY = "test-only";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.startsWith("https://generativelanguage.googleapis.com/")) {
      assert.equal(opts.headers["x-goog-api-key"], "test-only");
      if (calls++) return new Response(null, { status: 429 });
      return Response.json({
        steps: [
          {
            content: [
              {
                annotations: [
                  {
                    type: "place_citation",
                    name: "Sample",
                    url: "https://maps.google.com/example",
                  },
                  {
                    type: "place_citation",
                    name: "Bad",
                    url: "https://example.net",
                  },
                ],
              },
            ],
          },
        ],
      });
    }
    assert.ok(!opts.headers["x-goog-api-key"]);
    return Response.json({
      features: [
        url.includes("bbox=")
          ? {
              properties: {
                osm_type: "N",
                osm_id: 123,
                name: "Example",
                osm_value: "hotel",
              },
            }
          : {
              geometry: { coordinates: [10, 20] },
              properties: { name: "City", osm_value: "town" },
            },
      ],
    });
  });
  assert.ok((await hotels("")).error);
  assert.equal((await hotels("Delhi")).items.length, 1);
  assert.equal(
    (await hotels("Mumbai")).items[0].url,
    "https://www.openstreetmap.org/node/123",
  );
  assert.equal((await hotels("Kolkata")).source, "OpenStreetMap");
  assert.equal(calls, 2);
});
