import { Controls, Editor } from "./AdminActions.jsx";
import React, { useState, useEffect, useRef } from "react";
import {
  Plus,
  Users,
  CalendarDays,
  House,
  Star,
  Heart,
  LogOut,
  RefreshCw,
  ArrowLeft,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import "./admin.css";

const tables = {
  users: [
    "Users",
    Users,
    ["name", "status", "email", "bookings", "saved", "id"],
  ],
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
      "available",
      "price",
      "host",
      "place",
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
  available: "Free today",
  total_inr: "Total",
  user_id: "User ID",
  property_id: "Property ID",
  owner: "Owner ID",
  created_at: "Created (UTC)",
  cancelled_at: "Cancelled (UTC)",
};
async function request(path = "", body) {
  const response = await fetch(
    path === "/logout" ? "/api/logout" : "/api/admin",
    {
      cache: "no-store",
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    },
  );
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

  const [edit, openEditor] = useState(null),
    [notice, notify] = useState("");
  const hasActions = ["users", "bookings", "listings"].includes(tab);
  const version = useRef(0);
  function change(key) {
    notify("");
    setTab(key);
    setFilter("");
    go(0);
  }
  function reset() {
    openEditor(null);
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
      if (result) {
        setData(result);
        select((current) =>
          current
            ? (result.users.find((u) => u.id === current.id) ?? null)
            : null,
        );
      } else {
        reset();
        location.replace(path === "/logout" ? "/" : "/?login=1");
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
        location.replace("/?login=1");
      },
      Math.max(data.expires - Date.now(), 0),
    );
    return () => clearTimeout(timer);
  }, [data]);
  const home = (
    <a href="/">
      <ArrowLeft size={17} />
      User page
    </a>
  );
  if (!data)
    return (
      <main className="owner">
        <div className="wrap">
          {home}
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button onClick={() => load()}>Retry</button>
            </>
          ) : (
            <p>Checking your session…</p>
          )}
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
    if (c === "available") return x.available + " / " + x.roomCount;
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
        {edit && (
          <Editor
            edit={edit}
            close={() => openEditor(null)}
            refresh={(message) => {
              if (edit.title === "Add hotel") {
                select(null);
                change("listings");
              }
              notify(message);
              load();
            }}
          />
        )}
        {notice && (
          <div className="scope row" role="status">
            {notice}
            <button onClick={() => notify("")}>Dismiss</button>
          </div>
        )}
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
            {tab === "listings" && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => openEditor({ title: "Add hotel" })}
              >
                <Plus size={18} />
                Add hotel
              </button>
            )}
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
                  {hasActions && <th className="manage">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {results.slice(current * 12, current * 12 + 12).map((x, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c}>{cell(x, c)}</td>
                    ))}
                    {hasActions && (
                      <td className="manage">
                        <Controls
                          tab={tab}
                          item={x}
                          open={openEditor}
                          busy={busy}
                        />
                      </td>
                    )}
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
