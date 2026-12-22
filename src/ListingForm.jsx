import React from "react";
import { categories } from "./seed.js";
export default function ListingForm({ item, submit, busy }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.target));
      }}
    >
      <label>
        Title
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
      <label>
        Category
        <select name="category" defaultValue={item?.category}>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Price per night (₹)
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
          Max guests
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
        {item ? "Replace photo (optional)" : "Photo"} · up to{" "}
        {typeof __HOSTED__ !== "undefined" ? 4 : 8} MB
        <input type="file" accept="image/*" name="photo" required={!item} />
      </label>
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : "Save listing"}
      </button>
    </form>
  );
}
