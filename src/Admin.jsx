import React, { useState, useEffect, useRef } from "react";
import {
  Users,
  CalendarDays,
  House,
  Star,
  Heart,
  LogOut,
  RefreshCw,
  ArrowLeft,
  Search,
  ShieldCheck,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import "./admin.css";

const tables = {
  users: ["Users", Users, ["name", "email", "bookings", "saved", "id"]],
  bookings: [
    "Bookings",
    CalendarDays,
    [
      "guest",
      "name",
      "status",
      "check_in",
      "check_out",
      "guests",
      "rooms",
      "total_inr",
      "kind",
      "place",
      "created_at",
      "cancelled_at",
      "id",
      "user_id",
      "property_id",
    ],
  ],
  listings: [
    "Listings",
    House,
    [
      "title",
      "host",
      "place",
      "price",
      "capacity",
      "category",
      "description",
      "id",
      "owner",
    ],
  ],
  reviews: [
    "Reviews",
    Star,
    ["user", "listing", "stars", "comment", "user_id", "id", "property_id"],
  ],
  wishlists: [
    "Wishlists",
    Heart,
    ["user", "property", "user_id", "property_id"],
  ],
};
const money = (n) => "₹" + n.toLocaleString("en-IN");
const labels = {
  id: "ID",
  price: "Nightly price",
  total_inr: "Total",
  user_id: "User ID",
  property_id: "Property ID",
  owner: "Owner ID",
  created_at: "Created (UTC)",
  cancelled_at: "Cancelled (UTC)",
};
async function request(path = "", body) {
  const response = await fetch("/api/admin" + path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (response.status === 403 && !body) return null;
  if (!response.ok)
    throw Error(
      response.status === 401
        ? "Incorrect email or password."
        : "Could not reach the owner dashboard. Please retry.",
    );
  return response.json();
}
export default function Admin() {
  const [data, setData] = useState(null),
    [busy, working] = useState(true),
    [error, showError] = useState("");
  const [tab, setTab] = useState("users"),
    [filter, setFilter] = useState(""),
    [page, go] = useState(0),
    [person, select] = useState(null);
  const [visible, togglePassword] = useState(false);
  const version = useRef(0);
  function change(key) {
    setTab(key);
    setFilter("");
    go(0);
  }
  function reset() {
    setData(null);
    select(null);
    change("users");
  }
  async function load(path = "", body) {
    const current = ++version.current;
    working(true);
    showError("");
    try {
      if (path) await request(path, body);
      const result = path === "/logout" ? null : await request();
      if (version.current !== current) return;
      const redirected = new URLSearchParams(location.search).has("signin");
      if (redirected) history.replaceState(null, "", location.pathname);
      togglePassword(false);
      if (result) setData(result);
      else {
        reset();
        if (path === "/login" || redirected)
          showError(
            "Login succeeded, but the session cookie was blocked. Open this site in a browser with cookies enabled and try again.",
          );
      }
    } catch (e) {
      if (current === version.current) {
        reset();
        showError(e.message);
      }
    } finally {
      if (current === version.current) working(false);
    }
  }
  useEffect(() => {
    load();
    function hide() {
      version.current++;
      reset();
    }
    function restore(e) {
      if (e.persisted) load();
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(
      () => {
        version.current++;
        working(false);
        reset();
        showError("Your session expired. Log in again.");
      },
      Math.max(data.expires - Date.now(), 0),
    );
    return () => clearTimeout(timer);
  }, [data]);
  const home = (
    <a href="/">
      <ArrowLeft size={17} />
      Wanderlust
    </a>
  );
  if (!data)
    return (
      <main
        className="owner login-screen"
        style={{ "--login-photo": "url(/photos/0.jpg)" }}
      >
        <div className="login-box">
          {home}
          <ShieldCheck size={42} />
          <h1>Owner login</h1>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load("/login", Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <label>
              Owner email
              <input
                type="email"
                autoComplete="username"
                name="username"
                required
              />
            </label>
            <label>
              Password
              <span className="password-input">
                <input
                  name="password"
                  autoComplete="current-password"
                  type={visible ? "text" : "password"}
                  required
                  maxLength={128}
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => togglePassword((v) => !v)}
                >
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? "Please wait…" : "Open dashboard"}
            </button>
          </form>
        </div>
      </main>
    );
  const report = {
    ...data,
    bookings: data.bookings.map((b) => ({
      ...b,
      status: b.cancelled_at
        ? "Cancelled"
        : b.check_out <= new Date().toISOString().slice(0, 10)
          ? "Completed"
          : "Booked",
    })),
  };
  const [title, , columns] = tables[tab];
  function related(key) {
    return report[key].filter(
      (x) =>
        !person ||
        (key === "users" ? x.id : key === "listings" ? x.owner : x.user_id) ===
          person.id,
    );
  }
  const results = related(tab).filter((x) =>
    columns.some((c) =>
      String(x[c] ?? "")
        .toLowerCase()
        .includes(filter.toLowerCase().trim()),
    ),
  );
  const last = Math.max(0, Math.ceil(results.length / 12) - 1),
    current = Math.min(page, last);
  function cell(x, c) {
    if (tab === "users" && c === "name")
      return (
        <button
          className="link"
          onClick={() => {
            select(x);
            change("bookings");
          }}
        >
          {x.name}
        </button>
      );
    if (c === "status")
      return <span className={"flag " + x.status}>{x.status}</span>;
    if (c === "price" || c === "total_inr") return money(x[c]);
    return x[c] ?? "—";
  }
  return (
    <div className="owner console">
      <div className="wrap">
        <div className="row top">
          {home}
          <button onClick={() => load("/logout", {})} disabled={busy}>
            <LogOut size={17} />
            Log out
          </button>
        </div>
        <div className="row">
          <h1>Owner dashboard</h1>
          <button disabled={busy} onClick={() => load()}>
            <RefreshCw size={16} />
            {busy ? "Updating…" : "Refresh"}
          </button>
        </div>
        {person && (
          <div className="scope">
            <strong>{person.name}</strong> · {person.email}{" "}
            <button
              className="link"
              onClick={() => {
                select(null);
                change("users");
              }}
            >
              Show all users
            </button>
          </div>
        )}
        <div className="metrics">
          {Object.entries(tables).map(([key, [label, Icon]]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => change(key)}
            >
              <span>
                <Icon size={19} />
                {label}
              </span>
              <strong>{related(key).length}</strong>
            </button>
          ))}
        </div>
        <section>
          <div className="row tools">
            <h2>{title}</h2>
            <label>
              <Search size={17} />
              <input
                type="search"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  go(0);
                }}
                placeholder={"Search " + title.toLowerCase()}
              />
            </label>
          </div>
          {tab === "users" && (
            <p>
              Select a name to view that user’s bookings, listings, reviews and
              saved stays.
            </p>
          )}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c}>{labels[c] || c.replaceAll("_", " ")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.slice(current * 12, current * 12 + 12).map((x, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c}>{cell(x, c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!results.length && (
            <center>
              {filter ? "No matching records." : "No records yet."}
            </center>
          )}
          <div className="row pager">
            <small>
              {results.length} records · Page {current + 1} of {last + 1}
            </small>
            <div>
              <button
                disabled={!current}
                aria-label="Previous page"
                onClick={() => go(current - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                disabled={current === last}
                aria-label="Next page"
                onClick={() => go(current + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
