const cache = new Map();
const pending = new Map();
const dateValid = (date) =>
  typeof date === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().startsWith(date);
function providerUrl(value, domain) {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.hostname === domain || url.hostname.endsWith("." + domain))
    )
      return url;
  } catch {}
}
function offer(property, search) {
  const link = providerUrl(property.link, "booking.com");
  if (
    !link ||
    !link.pathname.startsWith("/hotel/") ||
    !property.name ||
    !(property.extracted_price > 0) ||
    property.sold_out ||
    property.available === false ||
    /sold out|unavailable|no availability/i.test(property.availability || "")
  )
    return;
  const { start, end, guests } = search;
  if (
    (property.check_in_date && property.check_in_date !== start) ||
    (property.check_out_date && property.check_out_date !== end)
  )
    return;
  for (const [key, value] of Object.entries({
    checkin: start,
    checkout: end,
    group_adults: String(guests),
    no_rooms: "1",
    group_children: "0",
  })) {
    if (link.searchParams.has(key) && link.searchParams.get(key) !== value)
      return;
    link.searchParams.set(key, value);
  }
  return {
    name: property.name,
    url: link.href,
    image: providerUrl(property.thumbnail, "bstatic.com")?.href,
    address: property.location || property.address,
    rating: property.rating,
    room: property.rooms
      ?.map((r) => r.name)
      .filter(Boolean)
      .join(" · "),
    availability: property.availability || "Rate listed for these dates",
    total: property.price || property.currency + " " + property.extracted_price,
    nightly: property.price_per_night,
    fees: property.taxes_and_fees,
    cancellation: property.free_cancellation === true,
  };
}
async function requestRates(search, key) {
  const params = new URLSearchParams({
    engine: "booking",
    q: search.place,
    check_in_date: search.start,
    check_out_date: search.end,
    adults: String(search.guests),
    rooms: "1",
    property_types: "204",
    currency: "INR",
    hl: "en-us",
    api_key: process.env.SERPAPI_KEY,
  });
  const response = await fetch("https://serpapi.com/search.json?" + params, {
    signal: AbortSignal.timeout(19000),
    redirect: "error",
  });
  if (!response.ok) throw Error("Provider unavailable");
  const body = await response.json();
  if (body.error || !Array.isArray(body.properties))
    throw Error("No usable response");
  const items = body.properties
    .map((p) => offer(p, search))
    .filter(Boolean)
    .slice(0, 12);
  const value = { source: "Booking.com", items };
  if (cache.size >= 100) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expires: Date.now() + 300000 });
  return value;
}
export async function rates(search) {
  const { start, end, guests } = search;
  if (
    !dateValid(start) ||
    !dateValid(end) ||
    start >= end ||
    start < new Date().toISOString().slice(0, 10) ||
    Date.parse(end) - Date.parse(start) > 90 * 86400000
  )
    return { error: "For hotel rates, select a future stay of 1–90 nights." };
  if (!Number.isInteger(guests) || guests < 1 || guests > 30)
    return { error: "Hotel searches support 1–30 adults." };
  if (!process.env.SERPAPI_KEY) return null;
  const key = JSON.stringify(search);
  if (cache.get(key)?.expires > Date.now()) return cache.get(key).value;
  if (!pending.has(key))
    pending.set(
      key,
      requestRates(search, key)
        .catch(() => null)
        .finally(() => pending.delete(key)),
    );
  return pending.get(key);
}
