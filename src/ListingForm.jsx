import React, { useState, useEffect } from "react";
import { categories } from "./seed.js";
export default function ListingForm({ item, submit, busy, creating = false }) {
  const hotel = creating || item?.category === "Hotels";
  const [photos, setPhotos] = useState([]);
  const limit = typeof __HOSTED__ !== "undefined" ? 4 : 8;
  useEffect(
    () => () => photos.forEach((url) => URL.revokeObjectURL(url)),
    [photos],
  );
  const previews = photos.length
    ? photos
    : item?.images?.length
      ? item.images
      : item
        ? [item.image]
        : [];
  function choose(event) {
    const input = event.target,
      files = Array.from(input.files);
    const invalid =
      files.length > 5 ||
      files.reduce((n, f) => n + f.size, 0) > limit * 1024 * 1024;
    input.setCustomValidity(
      invalid
        ? "Choose up to five photos within " + limit + " MB combined."
        : "",
    );
    if (invalid) input.reportValidity();
    setPhotos(invalid ? [] : files.map((file) => URL.createObjectURL(file)));
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.target));
      }}
    >
      <label>
        {hotel ? "Hotel name" : "Title"}
        <input
          name="title"
          defaultValue={item?.title}
          required
          maxLength={80}
        />
      </label>
      <label>
        City, country
        <input
          name="place"
          defaultValue={item?.place}
          required
          maxLength={80}
        />
      </label>
      {hotel ? (
        <input type="hidden" name="category" value="Hotels" />
      ) : (
        <label>
          Category
          <select name="category" defaultValue={item?.category}>
            {categories
              .filter((c) => c !== "Hotels")
              .map((c) => (
                <option key={c}>{c}</option>
              ))}
          </select>
        </label>
      )}
      <div className="pair">
        <label>
          {hotel ? "₹ per room / night" : "Price per night (₹)"}
          <input
            name="price"
            type="number"
            min="1"
            max="10000000"
            defaultValue={item?.price}
            required
          />
        </label>
        <label>
          {hotel ? "Guests per room" : "Max guests"}
          <input
            name="capacity"
            type="number"
            min="1"
            max="50"
            defaultValue={item?.capacity}
            required
          />
        </label>
      </div>
      {hotel && (
        <label>
          Total rooms
          <input
            required
            name="roomCount"
            type="number"
            min="0"
            max="1000"
            defaultValue={item?.roomCount ?? 1}
          />
          <small>
            Reservations are deducted automatically. Set 0 to pause if there are
            no active or upcoming bookings.
          </small>
        </label>
      )}
      <label>
        Description
        <textarea
          name="description"
          required
          maxLength="1500"
          defaultValue={item?.description}
        />
      </label>
      <label>
        {item ? "Replace all photos (optional)" : "Photos"} · First photo is the
        cover. 1–5 images, {limit} MB combined
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          name="photo"
          required={!item}
          onChange={choose}
        />
      </label>
      {previews.length > 0 && (
        <div className="photo-strip">
          {previews.map((url, i) => (
            <img
              key={url}
              src={url}
              alt={i === 0 ? "Cover photo" : "Photo " + (i + 1)}
            />
          ))}
        </div>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : creating ? "Publish hotel" : "Save listing"}
      </button>
    </form>
  );
}
