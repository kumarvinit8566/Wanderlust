import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import ListingForm from "./ListingForm.jsx";

export function Controls({ tab, item, open, busy }) {
  const button = (title, danger = false) => (
    <button
      disabled={busy}
      className={danger ? "danger" : ""}
      onClick={() => open({ title, item })}
    >
      {title}
    </button>
  );
  if (tab === "users")
    return item.status === "Owner" ? (
      <small>Protected</small>
    ) : (
      <>
        {button("Rename")}
        {item.status === "Suspended"
          ? button("Restore")
          : button("Suspend", true)}
      </>
    );
  if (tab === "listings")
    return (
      <>
        {button("Edit listing")}
        {button("Delete", true)}
      </>
    );
  return item.status === "Booked" ? button("Cancel booking", true) : "—";
}

export function Editor({ edit, close, refresh }) {
  const { title, item } = edit;
  const dialog = useRef();
  const [busy, lock] = useState(false),
    [error, show] = useState("");
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const cancel = title === "Cancel booking",
    remove = title === "Delete",
    creating = title === "Add hotel",
    listing = creating || title === "Edit listing",
    rename = title === "Rename";
  const target = creating
    ? "stays"
    : cancel
      ? item.kind === "hotel"
        ? "trips/" + item.id
        : "stays/" + item.property_id + "/book/" + item.id
      : remove || listing
        ? "stays/" + item.id
        : "admin/users/" + item.id;
  const explanation = cancel
    ? "This will cancel the Wanderlust reservation and keep its history. No external hotel will be contacted."
    : remove
      ? "This permanently removes the listing and its reviews. Cancel any current or upcoming bookings first."
      : title === "Suspend"
        ? "This signs the user out and blocks sign-in. Existing bookings and listings stay in place."
        : "This allows the user to sign in again.";
  async function save(form) {
    if (busy) return;
    lock(true);
    show("");
    try {
      const r = await fetch("/api/" + target, {
        method: creating
          ? "POST"
          : listing
            ? "PUT"
            : cancel || remove
              ? "DELETE"
              : "POST",
        headers: listing ? {} : { "Content-Type": "application/json" },
        body: listing
          ? form
          : JSON.stringify({
              action: title.toLowerCase(),
              name: form?.get("name"),
            }),
      });
      if (r.status === 401 || r.status === 403) {
        location.replace("/?login=1");
        return;
      }
      if (!r.ok)
        throw Error((await r.json()).error || "Could not save. Try again.");
      close();
      refresh(
        creating
          ? "Hotel published"
          : listing
            ? "Listing updated"
            : remove
              ? "Listing deleted"
              : cancel
                ? "Booking cancelled"
                : rename
                  ? "Name updated"
                  : title === "Restore"
                    ? "Account restored"
                    : "Account suspended",
      );
    } catch (e) {
      show(e.message);
      lock(false);
    }
  }
  return (
    <dialog
      className="dialog editor"
      aria-labelledby="edit-label"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row">
        <h2 id="edit-label">{remove ? "Delete listing" : title}</h2>
        <button aria-label="Close" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {listing ? (
        <ListingForm
          creating={creating}
          item={item}
          busy={busy}
          submit={save}
        />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(new FormData(e.target));
          }}
        >
          <div className="subject">
            <strong>{item.title || item.name}</strong>
            <small>
              {cancel
                ? item.guest + " · " + item.check_in + " → " + item.check_out
                : remove
                  ? item.place
                  : item.email}
            </small>
            {cancel && (
              <small>
                {item.kind === "hotel" ? "Demo hotel" : "Rental"} · {item.id}
              </small>
            )}
          </div>
          {rename ? (
            <label>
              Display name
              <input
                name="name"
                defaultValue={item.name}
                required
                maxLength={40}
              />
            </label>
          ) : (
            <p>{explanation}</p>
          )}
          <div className="row">
            <button type="button" disabled={busy} onClick={close}>
              Go back
            </button>
            <button className="primary" disabled={busy}>
              {busy
                ? "Saving…"
                : rename
                  ? "Save name"
                  : remove
                    ? "Delete listing"
                    : title}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
