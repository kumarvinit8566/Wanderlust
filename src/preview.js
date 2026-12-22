// Sample pricing only. No inventory is fetched or reserved by this function.
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const photos = [9, 7, 11, 23, 5, 4];
export function preview(hotel, index, { start, end, guests }) {
  const seed = Array.from(hotel.name).reduce(
    (n, c) => (Math.imul(n, 31) + c.codePointAt(0)) >>> 0,
    0,
  );
  const sample = {
    ...hotel,
    demo: true,
    image: "/photos/" + photos[index % photos.length] + ".jpg",
  };
  if (!start || !end) return sample;
  const rooms = Math.ceil((guests || 2) / 2);
  const nightly = 1500 + (seed % 45) * 100;
  const day = 86400000;
  let price = 0,
    available = Infinity;
  for (let time = Date.parse(start); time < Date.parse(end); time += day) {
    const weekday = new Date(time).getUTCDay();
    price += (nightly + ([5, 6].includes(weekday) ? 500 : 0)) * rooms;
    const daySeed = Math.imul(seed ^ (time / day), 2654435761) >>> 0;
    available = Math.min(available, 1 + (daySeed % 8));
  }
  const room = rooms + " × " + (guests === 1 ? "Single room" : "Double room");
  const availability =
    "Demo · " +
    (available < rooms
      ? "Not enough rooms"
      : available + " room" + (available === 1 ? "" : "s") + " available");
  return {
    ...sample,
    room,
    amount: price,
    canBook: available >= rooms,
    index,
    availability,
    total: inr.format(price),
    nightly: inr.format((price * day) / (Date.parse(end) - Date.parse(start))),
  };
}
