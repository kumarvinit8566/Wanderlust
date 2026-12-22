import React, { useState, useEffect } from "react";
import { Hotel, ArrowUpRight } from "lucide-react";
export default function HotelResults({ place }) {
  const [data, set] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/hotels?place=" + encodeURIComponent(place), {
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
  }, [place]);
  return (
    <section className="online" aria-live="polite">
      <h2>Hotels near {place}</h2>
      {!data ? (
        <p>Searching online for hotels…</p>
      ) : data.error ? (
        <p>{data.error}</p>
      ) : !data.items.length ? (
        <p>No hotels found. Try a nearby city or include the country.</p>
      ) : (
        <>
          <p>
            Open a map listing to check the location. Contact the hotel for
            rates and availability.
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
    </section>
  );
}
