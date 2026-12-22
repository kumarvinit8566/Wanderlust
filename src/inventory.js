// A checkout and a check-in on the same date share no occupied night.
export function peak(bookings, start, end = "9999-12-31") {
  const changes = new Map();
  for (const b of bookings) {
    if (b.end <= start || b.start >= end) continue;
    const day = b.start < start ? start : b.start;
    changes.set(day, (changes.get(day) || 0) + (b.rooms || 1));
    changes.set(b.end, (changes.get(b.end) || 0) - (b.rooms || 1));
  }
  let used = 0,
    maximum = 0;
  for (const day of [...changes.keys()].sort()) {
    used += changes.get(day);
    maximum = Math.max(maximum, used);
  }
  return maximum;
}
export function available(stay, start, end) {
  const count = stay.roomCount ?? 1;
  return start && end && end > start
    ? Math.max(0, count - peak(stay.bookings, start, end))
    : count;
}
export function inventory(data, body, stay, admin) {
  const hotel = data.category === "Hotels";
  if (stay && hotel !== (stay.category === "Hotels"))
    throw Object.assign(Error("Keep the original listing type."), {
      status: 400,
    });
  if (hotel && !admin)
    throw Object.assign(Error("Only the owner can publish hotels."), {
      status: 403,
    });
  const count = hotel ? Number(body.roomCount ?? stay?.roomCount ?? 1) : 1;
  if (!Number.isInteger(count) || count < 0 || count > 1000)
    throw Object.assign(Error("Enter 0–1000 rooms."), { status: 400 });
  const today = new Date().toISOString().slice(0, 10);
  const reservations = stay?.bookings || [];
  if (
    count < peak(reservations, today) ||
    reservations.some(
      (b) => b.end > today && b.guests > data.capacity * (b.rooms || 1),
    )
  )
    throw Object.assign(
      Error("Room count or guest limit conflicts with existing reservations."),
      { status: 409 },
    );
  data.roomCount = count;
}
export function quote(stay, { start, end, rooms, guests }) {
  const count = Number(rooms ?? Math.ceil(guests / stay.capacity));
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > guests ||
    guests > count * stay.capacity
  )
    throw Object.assign(Error("Check room and guest counts."), { status: 400 });
  if (count > available(stay, start, end))
    throw Object.assign(Error("Not enough rooms available for those dates."), {
      status: 409,
    });
  const total =
    ((Date.parse(end) - Date.parse(start)) / 86400000) * stay.price * count;
  if (!Number.isSafeInteger(total))
    throw Object.assign(Error("Check your dates."), { status: 400 });
  return { rooms: count, total };
}
