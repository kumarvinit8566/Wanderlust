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

test("Booking.com offers preserve occupancy, dates, room details and provider prices", async (t) => {
  process.env.SERPAPI_KEY = "test-credential";
  let calls = 0;
  const query = { start: "2099-02-02", end: "2099-02-05", guests: "3" };
  t.mock.method(globalThis, "fetch", async (input) => {
    const p = new URL(input).searchParams;
    assert.equal(p.get("adults"), "3");
    assert.equal(p.get("check_in_date"), query.start);
    assert.equal(p.get("check_out_date"), query.end);
    assert.equal(p.get("currency"), "INR");
    assert.equal(p.get("engine"), "booking");
    calls++;
    const offer = {
      name: "Fixture Hotel",
      link: "https://www.booking.com/hotel/in/fixture.html",
      thumbnail: "https://cf.bstatic.com/test.jpg",
      extracted_price: 6000,
      price: "INR 6000",
      rooms: [{ name: "Family Room" }],
      availability: "1 room left",
      taxes_and_fees: "INR 720",
    };
    return Response.json({
      properties: [
        offer,
        { ...offer, sold_out: true },
        { ...offer, link: "https://example.com/hotel/test" },
        { ...offer, check_out_date: "2099-02-06" },
        { ...offer, extracted_price: 0 },
      ],
    });
  });
  const value = await hotels("Manali", undefined, query);
  assert.equal(value.source, "Booking.com");
  assert.equal(value.items.length, 1);
  const [item] = value.items;
  assert.equal(item.room, "Family Room");
  assert.equal(item.total, "INR 6000");
  assert.equal(item.fees, "INR 720");
  assert.equal(item.availability, "1 room left");
  assert.equal(item.image, "https://cf.bstatic.com/test.jpg");
  assert.equal(new URL(item.url).searchParams.get("group_adults"), "3");
  assert.ok(!JSON.stringify(value).includes("test-credential"));
  await hotels("Manali", undefined, query);
  assert.ok(
    (await hotels("Manali", undefined, { ...query, end: query.start })).error,
  );
  assert.equal(calls, 1);
});

test("Search previews scale with dates and room count and do not create reservations", async () => {
  const { preview } = await import("./src/preview.js");
  const hotel = {
    name: "Example Inn",
    url: "https://www.openstreetmap.org/node/123",
  };
  const query = { start: "2027-03-10", end: "2027-03-12", guests: 2 };
  const value = preview(hotel, 0, query);
  assert.deepEqual(value, preview(hotel, 0, query));
  assert.equal(value.demo, true);
  assert.match(value.availability, /Demo/);
  assert.equal(preview(hotel, 0, {}).total, undefined);
  assert.equal(value.url, hotel.url);
  const amount = (s) => Number(s.replace(/\D/g, ""));
  assert.equal(
    amount(preview(hotel, 0, { ...query, guests: 3 }).total),
    2 * amount(value.total),
  );
  assert.ok(
    amount(preview(hotel, 0, { ...query, end: "2027-03-13" }).total) >
      amount(value.total),
  );
});
