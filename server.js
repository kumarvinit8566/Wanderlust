import { inventory, quote } from "./src/inventory.js";
import {
  accountPatch,
  ownerFromLogin,
  lifetime,
  requireOwner,
} from "./src/owner.js";
import { localBookings } from "./src/localBookings.js";
import { hotels } from "./src/hotels.js";
import express from "express";
import session from "express-session";
import MongoStore from "connect-mongo";
import mongoose from "mongoose";
import multer from "multer";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { build } from "esbuild";
import { existsSync } from "node:fs";
import { sampleListings, categories } from "./src/seed.js";
if (existsSync(".env")) process.loadEnvFile();
const { savePhoto, discard } = await import("./src/storage.js");
const app = express();
await build({
  entryPoints: ["src/main.jsx"],
  bundle: true,
  outdir: "dist",
  minify: true,
  loader: { ".woff2": "file", ".png": "file" },
});
await mongoose.connect(
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/wanderlust_portfolio",
  { serverSelectionTimeoutMS: 5000 },
);
const User = mongoose.model("User", {
  name: String,
  email: { type: String, unique: true },
  salt: String,
  hash: String,
  saved: [String],
  suspended: Boolean,
  sessionVersion: String,
});
const Stay = mongoose.model("Stay", {
  owner: String,
  host: String,
  title: String,
  place: String,
  price: Number,
  category: String,
  capacity: Number,
  description: String,
  image: String,
  images: [String],
  cloudIds: [String],
  roomCount: Number,
  cloudId: String,
  lat: Number,
  lng: Number,
  reviews: [{ author: String, name: String, stars: Number, comment: String }],
  bookings: [
    {
      user: String,
      start: String,
      end: String,
      rooms: Number,
      guests: Number,
      total: Number,
    },
  ],
});
await User.init();
if (process.env.NO_SEED !== "1") {
  const settings = mongoose.connection.collection("settings");
  if (!(await settings.findOne({ _id: "seeded" }))) {
    if (!(await Stay.exists({}))) await Stay.insertMany(sampleListings());
    await settings.updateOne(
      { _id: "seeded" },
      { $set: { initialized: true } },
      { upsert: true },
    );
  }
}
app.get("/hotels", async (req, res) =>
  res
    .set("Cache-Control", "no-store")
    .json(await hotels(req.query.place, undefined, req.query)),
);
app.use(express.static("public"), express.static("dist"));
app.use("/uploads", express.static("uploads"));
app.use(
  express.json({ limit: "32kb" }),
  session({
    secret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
    store: MongoStore.create({ client: mongoose.connection.getClient() }),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 604800000 },
  }),
);
function check(ok, message = "Invalid input", status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
function field(s, max = 80, min = 1) {
  check(
    typeof s === "string" && s.trim().length >= min && s.trim().length <= max,
    "Check the text fields and their lengths.",
  );
  return s.trim();
}
function integer(v, max) {
  check(Number.isInteger(+v) && +v > 0 && +v <= max, "Invalid number");
  return +v;
}
app.use("/api", async (req, res, next) => {
  if (req.session.uid && !req.session.owner) {
    const user = await User.findById(req.session.uid)
      .select("sessionVersion suspended")
      .lean();
    if (
      !user ||
      user.suspended ||
      user.sessionVersion !== req.session.sessionVersion
    )
      delete req.session.uid;
  }
  if (req.session.owner) {
    try {
      requireOwner(req.session.owner);
    } catch {
      delete req.session.uid;
      delete req.session.owner;
    }
  }
  next();
});
const id = (req) => req.session.uid;
const auth = (req, res, next) => {
  check(id(req), "Please log in.", 401);
  next();
};
const ledger = await localBookings(Stay);

app.use("/api/admin", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (req.method === "POST")
    check(
      req.is("application/json") &&
        (!req.headers.origin ||
          req.headers.origin === req.protocol + "://" + req.headers.host),
      "Invalid request.",
      403,
    );
  next();
});
async function startOwner(req, res, owner) {
  // The internal profile has no public signup address or password.
  const profile = await User.findOneAndUpdate(
    { email: "@owner" },
    { $setOnInsert: { name: "Owner", saved: [] } },
    { upsert: true, returnDocument: "after" },
  );
  await promisify(req.session.regenerate.bind(req.session))();
  req.session.uid = String(profile._id);
  req.session.owner = owner;
  req.session.cookie.maxAge = lifetime;
  res.set("Cache-Control", "no-store").json({ dashboard: true });
}
app.post("/api/admin/users/:id", async (req, res) => {
  requireOwner(req.session.owner);
  check(
    mongoose.isObjectIdOrHexString(req.params.id),
    "Account not found.",
    404,
  );
  const result = await User.updateOne(
    { _id: req.params.id, email: { $ne: "@owner" } },
    { $set: accountPatch(req.body) },
  );
  check(result.matchedCount, "Account not found or protected.", 404);
  res.json({});
});
app.get("/api/admin", async (req, res) => {
  requireOwner(req.session.owner);
  const users = await User.find().select("name email saved suspended").lean();
  for (const u of users)
    if (u.email === "@owner") {
      u.isOwner = true;
      u.email = process.env.OWNER_EMAIL;
    }
  const stays = await Stay.find().sort({ _id: -1 }).lean();
  res.json(ledger.report(users, stays, req.session.owner.expires));
});
app.post("/api/trips", auth, ledger.change);
app.delete("/api/trips/:id", auth, ledger.change);
app.get("/api/data", async (req, res) => {
  const user = id(req)
    ? await User.findById(id(req)).select("name saved").lean()
    : null;
  if (user) user.isOwner = !!req.session.owner;
  const listings = await Stay.find().sort({ _id: -1 }).lean();
  listings.sort((a, b) =>
    a.owner === "demo" && b.owner === "demo"
      ? String(a._id).localeCompare(String(b._id))
      : 0,
  );
  for (const s of listings) {
    delete s.cloudId;
    delete s.cloudIds;
    s.bookings = s.bookings.map((b) =>
      b.user === id(req)
        ? b
        : { start: b.start, end: b.end, rooms: b.rooms || 1 },
    );
  }
  res
    .set("Cache-Control", "no-store")
    .json({ user, listings, trips: ledger.list(id(req)) });
});
app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({})));
app.post(["/api/signup", "/api/login"], async (req, res) => {
  const email = field(req.body.email, 254).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "Enter a valid email.");
  const password = req.body.password;
  check(
    typeof password === "string" &&
      password.length >= 8 &&
      password.length <= 128,
    "Use 8–128 characters for your password.",
  );
  const signup = req.path.endsWith("signup");
  if (!signup) {
    const owner = await ownerFromLogin(email, password);
    if (owner) {
      check(
        req.is("application/json") &&
          (!req.headers.origin ||
            req.headers.origin === req.protocol + "://" + req.headers.host),
        "Invalid request.",
        403,
      );
      return startOwner(req, res, owner);
    }
  }
  let user = signup ? null : await User.findOne({ email });
  const salt = user?.salt || randomBytes(16).toString("hex");
  const hash = await promisify(scrypt)(password, salt, 64);
  if (signup)
    user = await User.create({
      email,
      name: field(req.body.name, 40),
      salt,
      hash: hash.toString("hex"),
    });
  else
    check(
      user && timingSafeEqual(Buffer.from(user.hash, "hex"), hash),
      "Invalid email or password.",
      401,
    );
  check(!user.suspended, "This account is suspended.", 403);
  await promisify(req.session.regenerate.bind(req.session))();
  req.session.uid = String(user._id);
  req.session.sessionVersion = user.sessionVersion;
  res.json({});
});
const upload = multer({
  limits: { fileSize: 8 * 1024 * 1024, files: 5, fields: 12 },
}).array("photo", 5);
app.param("stay", async (req, res, next, value) => {
  check(
    mongoose.isObjectIdOrHexString(value) &&
      (req.stay = await Stay.findById(value)),
    "Stay not found.",
    404,
  );
  next();
});
function owner(req, res, next) {
  check(
    req.session.owner || req.stay.owner === id(req),
    "Only the host can do this.",
    403,
  );
  next();
}
async function discardImages(stay) {
  const images = stay.images?.length ? stay.images : [stay.image];
  await Promise.all(
    images.map((image, i) =>
      discard({
        image,
        cloudId: stay.cloudIds?.[i] ?? (i === 0 ? stay.cloudId : null),
      }),
    ),
  );
}
async function publish(req, res) {
  const b = req.body;
  const data = {
    title: field(b.title),
    place: field(b.place),
    category: field(b.category),
    price: integer(b.price, 10000000),
    capacity: integer(b.capacity, 50),
    description: field(b.description, 1500),
  };
  check(categories.includes(data.category), "Choose a category.");
  inventory(data, b, req.stay, !!req.session.owner);
  check(req.stay || req.files?.length, "Add a photo.");
  check(
    !req.files || req.files.reduce((n, f) => n + f.size, 0) <= 8 * 1024 * 1024,
    "Choose up to 8 MB of photos combined.",
  );
  if (req.stay && data.place !== req.stay.place) {
    data.lat = null;
    data.lng = null;
  }
  const photos = [];
  try {
    for (const file of req.files || []) photos.push(await savePhoto(file));
    if (photos.length)
      Object.assign(data, photos[0], {
        images: photos.map((p) => p.image),
        cloudIds: photos.map((p) => p.cloudId),
      });
    if (req.stay) {
      const updated = await Stay.findOneAndUpdate(
        { _id: req.stay._id, __v: req.stay.__v },
        { $set: data, $inc: { __v: 1 } },
      );
      check(updated, "This property has changed. Refresh and try again.", 409);
      if (photos.length) await discardImages(updated);
    } else
      await Stay.create({
        ...data,
        owner: id(req),
        host: (await User.findById(id(req))).name,
      });
  } catch (e) {
    await Promise.all(photos.map(discard));
    throw e;
  }
  res.json({});
}
const path = "/api/stays/:stay";
app.post("/api/stays", auth, upload, publish);
app.put(path, auth, owner, upload, publish);
const today = () => new Date().toISOString().slice(0, 10);
app.delete(path, auth, owner, async (req, res) => {
  const deleted = await Stay.findOneAndDelete({
    _id: req.stay._id,
    "bookings.end": { $not: { $gt: today() } },
  });
  check(deleted, "Cannot delete a stay with upcoming reservations.", 409);
  await discardImages(deleted);
  await User.updateMany(
    { saved: req.params.stay },
    { $pull: { saved: req.params.stay } },
  );
  res.json({});
});
app.post(path + "/save", auth, async (req, res) => {
  await User.updateOne(
    { _id: id(req) },
    { [req.body.saved ? "$addToSet" : "$pull"]: { saved: req.params.stay } },
  );
  res.json({});
});
app.post(path + "/reviews", auth, async (req, res) => {
  const author = id(req);
  check(req.stay.owner !== author, "Hosts cannot rate their own stay.");
  const review = {
    author,
    name: (await User.findById(author)).name,
    stars: integer(req.body.stars, 5),
    comment: field(req.body.comment, 500),
  };
  check(
    (
      await Stay.updateOne(
        { _id: req.stay._id, "reviews.author": { $ne: author } },
        { $push: { reviews: review } },
      )
    ).modifiedCount,
    "You already reviewed this stay.",
    409,
  );
  res.json({});
});
app.delete(path + "/reviews/:rid", auth, async (req, res) => {
  check(
    (
      await Stay.updateOne(
        { _id: req.stay._id },
        { $pull: { reviews: { author: id(req), _id: req.params.rid } } },
      )
    ).modifiedCount,
    "Review not found.",
    404,
  );
  res.json({});
});
app.post(path + "/book", auth, async (req, res) => {
  const { start, end } = req.body;
  const guests = integer(req.body.guests, 50);
  check(
    [start, end].every(
      (d) =>
        typeof d === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().startsWith(d),
    ) &&
      start >= today() &&
      end > start,
    "Check your dates.",
  );
  check(req.stay.owner !== id(req), "Hosts cannot book their own stay.");
  const { rooms, total } = quote(req.stay, {
    start,
    end,
    guests,
    rooms: req.body.rooms,
  });
  const result = await Stay.updateOne(
    { _id: req.stay._id, __v: req.stay.__v },
    {
      $push: { bookings: { user: id(req), start, end, guests, rooms, total } },
      $inc: { __v: 1 },
    },
  );
  check(
    result.modifiedCount,
    "Dates unavailable or listing changed. Try again.",
    409,
  );
  await ledger.reconcile();
  res.json({});
});
app.delete(path + "/book/:bid", auth, async (req, res) => {
  const match = {
    ...(req.session.owner ? {} : { user: id(req) }),
    end: { $gt: today() },
    _id: req.params.bid,
  };
  check(
    (
      await Stay.updateOne(
        { _id: req.stay._id, bookings: { $elemMatch: match } },
        { $inc: { __v: 1 }, $pull: { bookings: match } },
      )
    ).modifiedCount,
    "Reservation not found.",
    404,
  );
  await ledger.reconcile();
  res.json({});
});
app.use((err, req, res, next) => {
  const status =
    err.code === 11000
      ? 409
      : err instanceof multer.MulterError || err.name === "CastError"
        ? 400
        : err.status || 500;
  if (status >= 500) console.error(err.message);
  res.status(status).json({
    error:
      err.code === 11000
        ? "Email already registered."
        : status >= 500
          ? "Server error. Check database and photo storage settings."
          : err.message,
  });
});
export const server = app.listen(
  Number(process.env.PORT || 3000),
  "127.0.0.1",
  () => console.log("Wanderlust at http://127.0.0.1:" + server.address().port),
);
