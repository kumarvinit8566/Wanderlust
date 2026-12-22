import { available } from "./inventory.js";
import ListingForm from "./ListingForm.jsx";
import Admin from "./Admin.jsx";
import HotelResults from "./HotelResults.jsx";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Heart,
  Eye,
  EyeOff,
  LayoutDashboard,
  MapPin,
  CalendarDays,
  Users,
  Menu,
  CircleUserRound,
  ChevronLeft,
  ChevronRight,
  Star,
  Search,
  SlidersHorizontal,
  LayoutGrid,
  House,
  TreePalm,
  MountainSnow,
  WavesLadder,
  Hotel,
  Waves,
  Trees,
  Building2,
  Tent,
  Sun,
  X,
  Minus,
  Plus,
  Compass,
  BriefcaseBusiness,
  LogOut,
} from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./style.css";
import { categories } from "./seed.js";
const icons = [
  LayoutGrid,
  House,
  TreePalm,
  MountainSnow,
  WavesLadder,
  Hotel,
  Waves,
  Trees,
  Building2,
  Tent,
  Sun,
  Hotel,
];
const money = (n) => "₹" + n.toLocaleString("en-IN");
const today = new Date().toISOString().slice(0, 10);
const blank = { place: "", start: "", end: "", guests: 0 };
const rating = (s) =>
  s.reviews.length
    ? (
        s.reviews.reduce((sum, r) => sum + r.stars, 0) / s.reviews.length
      ).toFixed(2)
    : "New";
async function api(url, body, method = "POST") {
  const form = body instanceof FormData;
  const r = await fetch(
    "/api/" + url,
    body === undefined
      ? {}
      : {
          method,
          headers: form ? {} : { "Content-Type": "application/json" },
          body: form ? body : JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function MapView({ s }) {
  const ref = useRef();
  useEffect(() => {
    const pos = [s.lat, s.lng],
      map = L.map(ref.current, { scrollWheelZoom: false }).setView(pos, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);
    L.circle(pos, { radius: 600, color: "#ed3856" }).addTo(map);
    return () => map.remove();
  }, [s._id]);
  return <div className="map" ref={ref} />;
}
function Dates({ q, set }) {
  return ["start", "end"].map((k, i) => (
    <label key={k} className="date">
      <CalendarDays />
      <span>
        {i ? "Check out" : "Check in"}
        <small>
          {q[k]
            ? new Date(q[k] + "T00:00").toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "Add dates"}
        </small>
      </span>
      <input
        aria-label={i ? "Check out" : "Check in"}
        type="date"
        min={(i && q.start) || today}
        value={q[k]}
        onClick={(e) => e.target.showPicker?.()}
        onChange={(e) => set({ ...q, [k]: e.target.value })}
      />
    </label>
  ));
}
function App() {
  const [{ user, listings, trips = [] }, data] = useState({
    user: null,
    listings: null,
  });
  const [visible, reveal] = useState(false);
  const [page, go] = useState("Explore"),
    [modal, show] = useState(""),
    [menu, toggle] = useState(false),
    [err, error] = useState(""),
    [busy, lock] = useState(false);
  const [photo, showPhoto] = useState(0);
  const [selected, pick] = useState(""),
    [slide, move] = useState(0),
    [cat, category] = useState("All stays"),
    [guests, pop] = useState(false);
  const [q, set] = useState(blank),
    [query, search] = useState(blank),
    [filter, apply] = useState({}),
    [booking, book] = useState(blank);
  const [hotel, setHotel] = useState(null);
  function chooseHotel(h) {
    setHotel(h);
    open(user ? "Book demo stay" : "Log in");
  }
  const [notice, tell] = useState("");
  const timer = useRef();
  const s = listings?.find((x) => x._id === selected);
  const mine = (x) => user?._id === x.owner;
  const saved = (x) => user?.saved.includes(x._id);
  function toast(msg) {
    tell(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => tell(""), 3200);
  }
  const refresh = () => api("data").then(data);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("login")) {
      history.replaceState(null, "", "/");
      open("Log in");
    }
    refresh().catch(() => error("Unable to load stays. Please reload."));
    function restore(event) {
      if (event.persisted) location.reload();
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  useEffect(() => {
    document.body.style.overflow = modal ? "hidden" : "";
    function escape(e) {
      if (e.key === "Escape") {
        open("");
        toggle(false);
        pop(false);
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [modal]);
  function open(m, x) {
    reveal(false);
    toggle(false);
    pop(false);
    error("");
    if (!["Book demo stay", "Sign up", "Log in", "Choose a view"].includes(m))
      setHotel(null);
    show(m);
    if (x) {
      showPhoto(0);
      pick(x._id);
      book({
        ...query,
        guests: query.guests || 1,
        rooms: Math.ceil((query.guests || 1) / x.capacity),
      });
    }
  }
  function reset() {
    set(blank);
    search(blank);
    category("All stays");
    apply({});
    go("Explore");
    open("");
  }
  function navigate(p) {
    if (p !== "Explore" && !user) return open("Log in");
    reset();
    go(p);
  }
  async function action(
    url,
    body = {},
    method = "POST",
    after = () => open(""),
    message = "",
  ) {
    if (busy) return;
    lock(true);
    error("");
    try {
      const result = await api(url, body, method);
      if (url === "login" && result.dashboard) {
        const session = await api("data");
        if (!session.user?.isOwner)
          throw Error("Please enable cookies and log in again.");
        data(session);
        open("Choose a view");
        return;
      }
      await refresh();
      after();
      if (message) toast(message);
    } catch (e) {
      error(e.message);
    } finally {
      lock(false);
    }
  }
  const path = "stays/" + selected;
  const nights =
    (Date.parse(booking.end) - Date.parse(booking.start)) / 86400000;
  const free = s ? available(s, booking.start, booking.end) : 0;
  const results = (listings || []).filter((x) => {
    if (page === "Wishlists") return saved(x);
    if (page === "My listings") return mine(x);
    if (page === "Trips") return x.bookings.some((b) => b.user === user?._id);
    return (
      (cat === "All stays" || x.category === cat) &&
      [x.place, x.title, x.category, x.description]
        .join(" ")
        .toLowerCase()
        .includes(query.place.trim().toLowerCase()) &&
      available(x, query.start, query.end) * x.capacity >=
        Math.max(1, query.guests) &&
      x.price >= Number(filter.min || 0) &&
      x.price <= Number(filter.max || Infinity) &&
      (!filter.top || Number(rating(x)) >= 4.5)
    );
  });
  if (filter.sort)
    results.sort((a, b) => (a.price - b.price) * Number(filter.sort));
  function heart(x) {
    return (
      <button
        className={"heart " + (saved(x) ? "saved" : "")}
        aria-label={saved(x) ? "Remove from wishlist" : "Save to wishlist"}
        onClick={() =>
          user
            ? action(
                "stays/" + x._id + "/save",
                { saved: !saved(x) },
                "POST",
                () => {},
                saved(x) ? "Removed from wishlist" : "Saved to wishlist",
              )
            : open("Log in")
        }
      >
        <Heart />
      </button>
    );
  }
  const title =
    page === "Explore"
      ? query.place ||
        query.start ||
        query.guests ||
        Object.values(filter).some(Boolean)
        ? results.length + " stays found"
        : "Popular stays"
      : page;
  return (
    <div
      onClick={() => {
        toggle(false);
        pop(false);
      }}
    >
      <header>
        <div className="wrap bar">
          <button className="brand" onClick={reset}>
            <svg
              width="43"
              height="40"
              viewBox="0 0 46 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 31 16 8Q18 5 20 9L32 31Q34 35 38 33L43 30 32 11Q30 8 28 12L17 31Q14 36 10 33L7 31" />
              <circle cx="23" cy="28" r="2" fill="currentColor" />
            </svg>
            Wanderlust
          </button>
          <nav>
            {["Explore", "Wishlists", "Trips"].map((p) => (
              <button
                key={p}
                className={page === p ? "active" : ""}
                onClick={() => navigate(p)}
              >
                {p}
              </button>
            ))}
          </nav>
          <div className="right">
            <button
              className="host"
              onClick={() => open(user ? "New listing" : "Sign up")}
            >
              <House size={18} />
              Become a host
            </button>
            <button
              className="profile"
              aria-label="Account menu"
              onClick={(e) => {
                e.stopPropagation();
                toggle(!menu);
              }}
            >
              <Menu size={19} />
              {user ? (
                <b>{user.name[0].toUpperCase()}</b>
              ) : (
                <CircleUserRound
                  size={30}
                  fill="none"
                  color="#50545a"
                  strokeWidth={1.5}
                />
              )}
            </button>
            {menu && (
              <div className="dropdown">
                {user?.isOwner && (
                  <a className="owner-entry" href="/admin/">
                    <LayoutDashboard size={19} />
                    Admin dashboard
                  </a>
                )}
                {user ? (
                  <>
                    <strong>{user.name}</strong>
                    <button onClick={() => navigate("My listings")}>
                      <House />
                      My listings
                    </button>
                    <button onClick={() => navigate("Trips")}>
                      <BriefcaseBusiness />
                      Trips
                    </button>
                    <button onClick={() => action("logout", {}, "POST", reset)}>
                      <LogOut />
                      Log out
                    </button>
                  </>
                ) : (
                  <>
                    <button onClick={() => open("Log in")}>Log in</button>
                    <button onClick={() => open("Sign up")}>Sign up</button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {page === "Explore" && (
          <>
            <section
              className="hero"
              style={{
                backgroundImage:
                  "linear-gradient(#10202335,#08181466),url(/photos/" +
                  [0, 18, 20][slide] +
                  ".jpg)",
              }}
            >
              <button
                className="prev"
                aria-label="Previous landscape"
                onClick={() => move((slide + 2) % 3)}
              >
                <ChevronLeft />
              </button>
              <button
                className="next"
                aria-label="Next landscape"
                onClick={() => move((slide + 1) % 3)}
              >
                <ChevronRight />
              </button>
              <h1>
                {
                  [
                    "Find your next escape",
                    "Discover hidden shores",
                    "Head for the hills",
                  ][slide]
                }
              </h1>
              <p>Unique stays, unforgettable experiences.</p>
              <form
                className="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  if ((q.start || q.end) && (!q.start || q.end <= q.start))
                    return toast(
                      "Choose both dates, with check-out after check-in.",
                    );
                  search(q);
                  pop(false);
                }}
              >
                <label>
                  <MapPin />
                  <span>
                    Where
                    <input
                      placeholder="Search stays & hotels"
                      value={q.place}
                      onChange={(e) => set({ ...q, place: e.target.value })}
                    />
                  </span>
                </label>
                <Dates q={q} set={set} />
                <div className="guest" onClick={(e) => e.stopPropagation()}>
                  <button type="button" onClick={() => pop(!guests)}>
                    <Users />
                    <span>
                      Who
                      <small>
                        {q.guests
                          ? q.guests + " guest" + (q.guests > 1 ? "s" : "")
                          : "Add guests"}
                      </small>
                    </span>
                  </button>
                  {guests && (
                    <div className="dropdown counter">
                      Guests
                      <button
                        type="button"
                        aria-label="Fewer guests"
                        onClick={() =>
                          set({ ...q, guests: Math.max(0, q.guests - 1) })
                        }
                      >
                        <Minus />
                      </button>
                      {q.guests}
                      <button
                        type="button"
                        aria-label="More guests"
                        onClick={() =>
                          set({ ...q, guests: Math.min(50, q.guests + 1) })
                        }
                      >
                        <Plus />
                      </button>
                    </div>
                  )}
                </div>
                <button className="primary">
                  <Search size={20} />
                  Search
                </button>
              </form>
              <div className="dots">
                {[0, 1, 2].map((i) => (
                  <button
                    key={i}
                    aria-label={"Landscape " + (i + 1)}
                    className={slide === i ? "on" : ""}
                    onClick={() => move(i)}
                  />
                ))}
              </div>
            </section>
            <section className="categories">
              <div>
                {["All stays", ...categories].map((c, i) => {
                  const Icon = icons[i];
                  return (
                    <button
                      key={c}
                      className={cat === c ? "active" : ""}
                      onClick={() => category(c)}
                    >
                      <Icon />
                      {c}
                    </button>
                  );
                })}
              </div>
              <button className="filters" onClick={() => open("Filters")}>
                <SlidersHorizontal size={17} />
                Filters{Object.values(filter).some(Boolean) ? " •" : ""}
              </button>
            </section>
          </>
        )}
        {page === "Explore" && query.place.trim() && (
          <HotelResults
            key={JSON.stringify(query)}
            query={query}
            reserve={chooseHotel}
            busy={busy}
          />
        )}
        <div className="heading">
          <h2>{title}</h2>
          {page === "My listings" ? (
            <button className="primary" onClick={() => open("New listing")}>
              Add listing
            </button>
          ) : title.endsWith("found") || cat !== "All stays" ? (
            <button className="link" onClick={reset}>
              Clear all
            </button>
          ) : null}
        </div>
        {!modal && err && <p role="alert">{err}</p>}
        {page === "Trips" && trips.length > 0 && (
          <section className="trip-list">
            {trips.map((t) => (
              <article className="trip-record" key={t.id}>
                <img src={t.image} alt="Sample accommodation" />
                <div>
                  <small>
                    {t.cancelled_at ? "Cancelled" : "Saved"} · Demo booking ·{" "}
                    {t.id.slice(0, 8).toUpperCase()}
                  </small>
                  <h3>{t.name}</h3>
                  {t.place} · {t.start} → {t.end}
                  <p>
                    {t.guests} guest{t.guests === 1 ? "" : "s"} · {t.rooms} room
                    {t.rooms === 1 ? "" : "s"} · {money(t.total)}
                  </p>
                </div>
                {!t.cancelled_at && (
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() =>
                      confirm("Cancel this demo booking?") &&
                      action(
                        "trips/" + t.id,
                        {},
                        "DELETE",
                        () => {},
                        "Demo booking cancelled",
                      )
                    }
                  >
                    Cancel demo booking
                  </button>
                )}
              </article>
            ))}
          </section>
        )}
        <div className="grid">
          {results.map((x) => (
            <article key={x._id}>
              <button className="card" onClick={() => open("Details", x)}>
                <img src={x.image} alt={x.title} />
                <div className="row">
                  <strong>{x.place}</strong>
                  <span>
                    <Star size={15} fill="currentColor" />
                    {rating(x)}
                  </span>
                </div>
                <small>{x.title}</small>
                <div>
                  <b>{money(x.price)}</b> /{" "}
                  {x.category === "Hotels" ? "room / " : ""}night{" "}
                  {x.category === "Hotels" && query.start && (
                    <small>
                      {available(x, query.start, query.end)} rooms available
                    </small>
                  )}
                </div>
              </button>
              {heart(x)}
              {page === "Trips" &&
                x.bookings
                  .filter((b) => b.user === user._id)
                  .map((b) => (
                    <div key={b._id} className="trip">
                      {b.start} → {b.end}
                      <p>
                        {b.guests} guest(s) · {b.rooms || 1} room(s) ·{" "}
                        {money(b.total)}
                      </p>
                      <button
                        className="link"
                        onClick={() =>
                          confirm("Cancel this reservation?") &&
                          action(
                            "stays/" + x._id + "/book/" + b._id,
                            {},
                            "DELETE",
                          )
                        }
                      >
                        Cancel reservation
                      </button>
                    </div>
                  ))}
            </article>
          ))}
        </div>
        {!results.length && !(page === "Trips" && trips.length) && (
          <center>
            <Compass size={38} />
            <h3>
              {!listings
                ? "Loading stays…"
                : page === "Explore"
                  ? "No Wanderlust rentals match your search"
                  : "Nothing here yet"}
            </h3>
            <button className="link" onClick={reset}>
              Explore all stays
            </button>
          </center>
        )}
      </main>
      <footer>© Wanderlust · Property rental platform</footer>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {modal && (
        <div className="overlay" onClick={() => !busy && open("")}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={modal}
            className={"dialog " + (modal === "Details" ? "wide" : "")}
            onClick={(e) => e.stopPropagation()}
            key={modal}
          >
            <div className="row">
              <h2>{modal === "Details" ? s.title : modal}</h2>
              <button
                aria-label="Close"
                disabled={busy}
                onClick={() => open("")}
              >
                <X />
              </button>
            </div>
            {err && <p role="alert">{err}</p>}
            {modal === "Choose a view" && user?.isOwner && (
              <div className="choose-view">
                <p>Where would you like to go?</p>
                <button onClick={() => open(hotel ? "Book demo stay" : "")}>
                  <Compass />
                  <span>
                    User page<small>Explore stays, wishlists and trips</small>
                  </span>
                  <ChevronRight />
                </button>
                <a href="/admin/">
                  <LayoutDashboard />
                  <span>
                    Admin dashboard
                    <small>View users, bookings and listings</small>
                  </span>
                  <ChevronRight />
                </a>
              </div>
            )}
            {modal === "Book demo stay" && hotel && (
              <>
                <h3>{hotel.name}</h3>
                <p>
                  {query.place} · {query.start} → {query.end}
                </p>
                <p>
                  {query.guests || 2} guest(s) · {hotel.room}
                </p>
                <strong>Sample total {hotel.total}</strong>
                <p>
                  This saves a record in Trips. No payment is taken and the
                  hotel will not receive a reservation.
                </p>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    action(
                      "trips",
                      {
                        name: hotel.name,
                        place: query.place.trim(),
                        index: hotel.index,
                        start: query.start,
                        end: query.end,
                        guests: query.guests || 2,
                      },
                      "POST",
                      () => navigate("Trips"),
                      "Demo booking saved",
                    )
                  }
                >
                  Save demo booking
                </button>
              </>
            )}
            {["Log in", "Sign up"].includes(modal) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  action(
                    modal === "Log in" ? "login" : "signup",
                    Object.fromEntries(new FormData(e.target)),
                    "POST",
                    hotel ? () => open("Book demo stay") : reset,
                    "Welcome to Wanderlust",
                  );
                }}
              >
                {modal === "Sign up" && (
                  <label>
                    Name
                    <input name="name" required maxLength={40} />
                  </label>
                )}
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="username"
                    required
                  />
                </label>
                <label>
                  Password
                  <span className="password-input">
                    <input
                      autoComplete={
                        modal === "Log in" ? "current-password" : "new-password"
                      }
                      type={visible ? "text" : "password"}
                      name="password"
                      minLength="8"
                      required
                      placeholder="At least 8 characters"
                    />
                    <button
                      type="button"
                      aria-label={visible ? "Hide password" : "Show password"}
                      onClick={() => reveal(!visible)}
                    >
                      {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                    </button>
                  </span>
                </label>
                <button disabled={busy} className="primary">
                  {modal}
                </button>
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    open(modal === "Log in" ? "Sign up" : "Log in")
                  }
                >
                  {modal === "Log in"
                    ? "Create an account"
                    : "Already a member? Log in"}
                </button>
              </form>
            )}
            {modal === "Filters" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = Object.fromEntries(new FormData(e.target));
                  if (f.max && +f.max < +f.min)
                    return error("Maximum must be at least the minimum.");
                  apply(f);
                  open("");
                }}
              >
                <div className="pair">
                  {["min", "max"].map((k) => (
                    <label key={k}>
                      {k === "min" ? "Minimum" : "Maximum"} (₹ / night)
                      <input
                        type="number"
                        min="0"
                        name={k}
                        defaultValue={filter[k]}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  Sort by
                  <select name="sort" defaultValue={filter.sort}>
                    <option value="">Recommended</option>
                    <option value="1">Price, low to high</option>
                    <option value="-1">Price, high to low</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="top"
                    defaultChecked={!!filter.top}
                  />{" "}
                  Rated 4.5 or higher
                </label>
                <button className="primary">Show stays</button>
                <button
                  type="button"
                  onClick={() => {
                    apply({});
                    open("");
                  }}
                >
                  Clear filters
                </button>
              </form>
            )}
            {["New listing", "Edit listing"].includes(modal) && (
              <ListingForm
                item={modal === "Edit listing" ? s : null}
                busy={busy}
                submit={(form) =>
                  action(
                    modal === "Edit listing" ? path : "stays",
                    form,
                    modal === "Edit listing" ? "PUT" : "POST",
                    () => navigate("My listings"),
                    "Listing saved",
                  )
                }
              />
            )}
            {modal === "Details" && (
              <>
                <p>
                  {s.place} · {s.capacity} guests{" "}
                  {s.category === "Hotels" ? "per room" : ""} · ★ {rating(s)}
                </p>
                <img src={s.images?.[photo] || s.image} alt={s.title} />
                {s.images?.length > 1 && (
                  <div className="photo-strip">
                    {s.images.map((src, i) => (
                      <button
                        key={src}
                        aria-label={"Show photo " + (i + 1)}
                        aria-pressed={photo === i}
                        onClick={() => showPhoto(i)}
                      >
                        <img src={src} alt="" />
                      </button>
                    ))}
                  </div>
                )}
                <h3>
                  {s.category} · Hosted by {s.host}
                </h3>
                <p>{s.description}</p>
                {mine(s) ? (
                  <>
                    <div className="row">
                      <button
                        className="primary"
                        onClick={() => open("Edit listing")}
                      >
                        Edit listing
                      </button>
                      <button
                        className="link"
                        onClick={() =>
                          confirm("Delete this listing and all its reviews?") &&
                          action(path, {}, "DELETE")
                        }
                      >
                        Delete listing
                      </button>
                    </div>
                    {s.bookings.map((b, i) => (
                      <p key={i}>
                        Reserved {b.start} → {b.end} · {b.rooms || 1} room(s)
                      </p>
                    ))}
                  </>
                ) : (
                  <form
                    className="reserve"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!user) return open("Log in");
                      if (!(nights > 0))
                        return error(
                          "Choose valid check-in and check-out dates.",
                        );
                      action(
                        path + "/book",
                        booking,
                        "POST",
                        () => navigate("Trips"),
                        "Reservation confirmed",
                      );
                    }}
                  >
                    <b>
                      {money(s.price)} /{" "}
                      {s.category === "Hotels" ? "room / " : ""}night
                    </b>
                    <div className="pair">
                      <Dates q={booking} set={book} />
                    </div>
                    <label>
                      Guests
                      <input
                        type="number"
                        min="1"
                        max={Math.min(50, s.capacity * (s.roomCount ?? 1))}
                        required
                        value={booking.guests}
                        onChange={(e) =>
                          book({
                            ...booking,
                            guests: e.target.value,
                            rooms: Math.max(
                              1,
                              Math.ceil(e.target.value / s.capacity),
                            ),
                          })
                        }
                      />
                    </label>
                    {s.category === "Hotels" && (
                      <label>
                        Rooms
                        <input
                          required
                          type="number"
                          min={Math.max(
                            1,
                            Math.ceil(booking.guests / s.capacity),
                          )}
                          max={Math.min(free, +booking.guests)}
                          value={booking.rooms}
                          onChange={(e) =>
                            book({ ...booking, rooms: e.target.value })
                          }
                        />
                        <small>
                          {nights > 0
                            ? free + " available for your dates"
                            : "Choose dates to check availability"}
                        </small>
                      </label>
                    )}
                    <button
                      className="primary"
                      disabled={busy || free < Number(booking.rooms)}
                    >
                      {free < Number(booking.rooms)
                        ? "Not enough rooms"
                        : "Reserve" +
                          (nights > 0
                            ? " · " + money(nights * s.price * booking.rooms)
                            : "")}
                    </button>
                    <small>Demo reservation · No payment required</small>
                  </form>
                )}
                {s.lat && (
                  <>
                    <h3>Approximate location</h3>
                    <MapView s={s} />
                  </>
                )}
                <h3>Reviews ({s.reviews.length})</h3>
                {s.reviews.map((r) => (
                  <p key={r._id}>
                    <b>
                      {r.name} · {r.stars} ★
                    </b>{" "}
                    {r.author === user?._id && (
                      <button
                        className="link"
                        onClick={() =>
                          action(
                            path + "/reviews/" + r._id,
                            {},
                            "DELETE",
                            () => {},
                          )
                        }
                      >
                        Remove
                      </button>
                    )}
                    <br />
                    {r.comment}
                  </p>
                ))}
                {!mine(s) && !s.reviews.some((r) => r.author === user?._id) && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      user
                        ? action(
                            path + "/reviews",
                            Object.fromEntries(new FormData(e.target)),
                            "POST",
                            () => {},
                            "Review posted",
                          )
                        : open("Log in");
                    }}
                  >
                    <select name="stars" aria-label="Stars">
                      {[5, 4, 3, 2, 1].map((i) => (
                        <option key={i} value={i}>
                          {i} ★
                        </option>
                      ))}
                    </select>
                    <textarea
                      placeholder="Share your experience"
                      required
                      name="comment"
                      maxLength="500"
                    />
                    <button className="primary" disabled={busy}>
                      Post review
                    </button>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  location.pathname.startsWith("/admin/") ? <Admin /> : <App />,
);
