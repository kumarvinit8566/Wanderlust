import { preview } from "./preview.js";
import React, { useState, useEffect } from "react";
import { Hotel, ArrowUpRight } from "lucide-react";
function Offer({ item: h, nights, reserve, busy }) {
  const [failed, fail] = useState(false);
  return (
    <article className="offer">
      {h.image && !failed ? (
        <img
          src={h.image}
          referrerPolicy="no-referrer"
          alt={h.demo ? "Illustrative accommodation" : h.name}
          loading="lazy"
          onError={() => fail(true)}
        />
      ) : (
        <div className="no-photo">
          <Hotel />
          Photo unavailable
        </div>
      )}
      {h.demo && <span className="sample-tag">Sample photo</span>}
      <div className="offer-body">
        <div className="row">
          <strong>{h.name}</strong>
          {h.rating > 0 && <b>{h.rating}/10</b>}
        </div>
        <small>{h.address}</small>
        <p>{h.room}</p>
        <small className="inventory">{h.availability}</small>
        {h.cancellation && <small>Free cancellation · terms apply</small>}
        {h.total && (
          <div className="quote">
            {h.demo && <small>Sample stay total</small>}
            <strong>{h.total}</strong> for {nights} night
            {nights !== 1 ? "s" : ""}
            {h.nightly && (
              <small>
                {h.nightly} {h.demo ? "average per night" : "per night"}
              </small>
            )}
            <small>
              {h.demo
                ? "Illustrative pricing only"
                : h.fees
                  ? "Plus " + h.fees + " in taxes and fees"
                  : "Check taxes and fees on Booking.com"}
            </small>
          </div>
        )}
        <a
          className="provider-link"
          href={h.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {h.demo ? "View hotel on map" : "View rooms on Booking.com"}{" "}
          <ArrowUpRight size={16} />
        </a>
        {h.canBook && reserve && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => reserve(h)}
          >
            Book demo stay
          </button>
        )}
      </div>
    </article>
  );
}
export default function HotelResults({ query, reserve, busy }) {
  const { place, start, end } = query;
  const guests = query.guests || 2;
  const params = new URLSearchParams({ place, start, end, guests }).toString();
  const nights = (Date.parse(end) - Date.parse(start)) / 86400000;
  const [data, set] = useState(null);
  const rooms = data?.source === "Booking.com" ? 1 : Math.ceil(guests / 2);
  const booking =
    "https://www.booking.com/searchresults.html?" +
    new URLSearchParams({
      ss: place,
      checkin: start,
      checkout: end,
      group_adults: guests,
      no_rooms: rooms,
      group_children: 0,
      selected_currency: "INR",
    });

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
          {start} → {end} · {guests} adult{guests !== 1 ? "s" : ""} · {rooms}{" "}
          room{rooms > 1 ? "s" : ""}
        </p>
      )}
      {!data ? (
        <p>
          {start
            ? "Finding hotels for your dates…"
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
          <p className="demo-info">
            <strong>Search demo</strong>{" "}
            {start
              ? "Photos, prices and room counts are examples. No rooms are reserved."
              : "Choose dates to preview sample prices and room availability."}
          </p>
          <div className="offers">
            {data.items.map((h, i) => (
              <Offer
                key={h.url}
                item={preview(h, i, query)}
                reserve={reserve}
                busy={busy}
                nights={nights}
              />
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
          Check real rates on Booking.com <ArrowUpRight size={17} />
        </a>
      )}
    </section>
  );
}
