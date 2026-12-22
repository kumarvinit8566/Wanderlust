import { getStore } from "@netlify/blobs";
import { hotels } from "../../src/hotels.js";
export const config = {
  path: "/hotels",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip"] },
};
export default async function handler(request) {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  const result = await hotels(
    new URL(request.url).searchParams.get("place"),
    getStore({ name: "hotel-search", consistency: "strong" }),
  );
  return Response.json(result, {
    headers: {
      "Cache-Control":
        result.source === "OpenStreetMap" ? "public, max-age=300" : "no-store",
    },
  });
}
