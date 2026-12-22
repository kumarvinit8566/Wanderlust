import React, { useState, useEffect } from "react";
import { Hotel, ArrowUpRight } from "lucide-react";
function Offer({ item: h, nights }) {
  const [failed, fail] = useState(false);
  return (
    <a className="offer" href={h.url} target="_blank" rel="noopener noreferrer">
      {h.image && !failed ? (
        <img
          src={h.image}
          referrerPolicy="no-referrer"
          alt={h.name}
          loading="lazy"
          onError={() => fail(true)}
        />
      ) : (
        <div className="no-photo">
          <Hotel />
          Photo unavailable
        </div>
      )}
      <div className="offer-body">
        <div className="row">
          <strong>{h.name}</strong>
          {h.rating > 0 && <b>{h.rating}/10</b>}
        </div>
        <small>{h.address}</small>
        <p>{h.room}</p>
        <small className="inventory">{h.availability}</small>
        {h.cancellation && <small>Free cancellation · terms apply</small>}
        <div className="quote">
          <strong>{h.total}</strong> for {nights} night{nights !== 1 ? "s" : ""}
          {h.nightly && <small>{h.nightly} per night</small>}
          <small>
            {h.fees
              ? "Plus " + h.fees + " in taxes and fees"
              : "Check taxes and fees on Booking.com"}
          </small>
        </div>
        <div className="provider-link">
          View rooms on Booking.com <ArrowUpRight size={16} />
        </div>
      </div>
    </a>
  );
}
export default function HotelResults({ query }) {
  const { place, start, end } = query;
  const guests = query.guests || 2;
  const params = new URLSearchParams({ place, start, end, guests }).toString();
  const nights = (Date.parse(end) - Date.parse(start)) / 86400000;
  const booking =
    "https://www.booking.com/searchresults.html?" +
    new URLSearchParams({
      ss: place,
      checkin: start,
      checkout: end,
      group_adults: guests,
      no_rooms: 1,
      group_children: 0,
      selected_currency: "INR",
    });
  const [data, set] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/hotels?" + params, {
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(set)
      .catch(() => {
        if (!controller.signal.aborted)
          set({ error: "Please wait a minute and try again." });
      });
    return () => controller.abort();
  }, [params]);
  return (
    <section className="online" aria-live="polite">
      <h2>Hotels near {place}</h2>
      {start && (
        <p>
          {start} → {end} · {guests} adult{guests !== 1 ? "s" : ""} · 1 room
        </p>
      )}
      {!data ? (
        <p>
          {start
            ? "Checking hotel availability…"
            : "Searching online for hotels…"}
        </p>
      ) : data.source === "Booking.com" ? (
        <>
          {data.items.length ? (
            <>
              <div className="offers">
                {data.items.map((h) => (
                  <Offer key={h.url} item={h} nights={nights} />
                ))}
              </div>
              <small>
                Booking.com results via SerpApi. Prices and availability may
                change. Confirm the final rate before booking.
              </small>
            </>
          ) : (
            <p>
              No matching hotel offers were returned. Try another date or
              destination.
            </p>
          )}
        </>
      ) : data.error ? (
        <p>{data.error}</p>
      ) : !data.items.length ? (
        <p>No hotels found. Try a nearby city or include the country.</p>
      ) : (
        <>
          <p>
            {start
              ? "Live rates are unavailable here. These map listings have no confirmed availability."
              : "Add check-in and check-out dates to check room availability and prices."}
          </p>
          <div>
            {data.items.map((h) => (
              <a
                key={h.url}
                href={h.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Hotel />
                <span>
                  {h.name}
                  <small>{h.address || "View on Google Maps"}</small>
                </span>
                <ArrowUpRight size={18} />
              </a>
            ))}
          </div>
          <small>
            {data.source === "OpenStreetMap" ? (
              <>
                Hotel data ©{" "}
                <a href="https://www.openstreetmap.org/copyright">
                  OpenStreetMap contributors
                </a>{" "}
                via Photon
              </>
            ) : (
              "Google Maps · Found with Gemini"
            )}
          </small>
        </>
      )}
      {start && data && !data.error && (
        <a
          className="booking-fallback"
          href={booking}
          target="_blank"
          rel="noopener noreferrer"
        >
          Check these dates on Booking.com <ArrowUpRight size={17} />
        </a>
      )}
    </section>
  );
}
