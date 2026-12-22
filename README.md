# Wanderlust

[Open the live demo](https://wanderlust-vinit-kumar.netlify.app)

A MERN property rental platform for browsing vacation homes, publishing stays and managing reservations. Prices are in Indian rupees. The 12 initial listings and their reviews are fictional. Reservations persist in MongoDB and involve no payments.

![Wanderlust desktop](docs/desktop.jpg)

[Mobile preview](docs/mobile.jpg) · [Photo sources on Unsplash](photos.txt)

## Run locally

On the configured Windows workspace, double-click **Start Wanderlust.cmd** when the server is stopped. Keep the terminal open and visit http://127.0.0.1:3000.

For a fresh checkout, use Node.js 24 with npm and a running local MongoDB server.

```sh
npm ci
npm start
```

The app compiles the client at startup. Restart after editing React or CSS. The default database is wanderlust_portfolio on 127.0.0.1 port 27017. The app adds example stays once when initializing an empty catalog. Set NO_SEED=1 to skip this.

## Photo storage

Multer accepts one image up to 8 MB per listing. Sharp validates, resizes and converts uploads to WebP. Local uploads go into uploads/. To use Cloudinary, copy .env.example to .env, set CLOUDINARY_URL to the credential URL from your Cloudinary account and restart. Upload a new photo and check that its URL is on res.cloudinary.com. Previously saved images stay in their original storage. Keep credentials private. Set SESSION_SECRET to a long random value to preserve login sessions across restarts.

## Interview walkthrough

1. Search for Goa. Clear the search and try the Cabins category or filter by price.
2. Choose **Become a host**, create an account and click **Become a host** again. Publish a listing with a photo. Use the account menu to open **My listings** and edit the nightly price.
3. In a private window, sign up with a second email. Save the property, check **Wishlists**, open the property and reserve two nights. Check the total in **Trips**. Add a review.
4. Refresh the host window. Open the listing to see reserved dates. The server prevents deletion while future reservations exist. Cancel the guest reservation from **Trips**, then delete the listing as the host.

## How it works

- React components in src/main.jsx render search, filters, forms, trips and wishlists. The browser filters a small catalog obtained from GET /api/data. For a larger catalog, move filtering and pagination into indexed database queries.
- Express in server.js uses scrypt with a per-user salt and MongoDB-backed sessions. The server checks listing ownership before accepting edits or deleting photos.
- Booking dates use a half-open interval. A stay ending on another guest's check-in day is allowed. One conditional MongoDB update checks for overlapping dates and inserts a booking atomically. The server calculates the total from the stored price.
- src/storage.js manages local and Cloudinary uploads. Leaflet displays approximate locations for demo stays with coordinates. Map tiles need internet.
- Run **npm test** or **node --test test.js** with local MongoDB running. The integration test creates a temporary database, exercises host and guest actions including concurrent reservations, and drops only its own test database.

## Résumé wording

**Wanderlust | React, Node.js, Express, MongoDB**

- Built a responsive rental platform with session authentication, owner-only listing management and filters for destination, availability, capacity and price.
- Implemented Multer photo uploads with optional Cloudinary storage and tested concurrent booking requests against MongoDB to prevent double bookings.

This is a local portfolio demo. Before public deployment, configure HTTPS, secure cookies, request throttling, abuse controls and durable photo storage.

## Netlify portfolio demo

The Netlify deploy uses the same React client and demo listings as the local app. The hosted API in netlify/functions/api.mjs runs on Netlify Functions and stores accounts, sessions, photos and listing data in Netlify Blobs. This is a separate database from the local MERN app. The hosted version accepts JPEG, PNG and WebP files up to 4 MB. Use sample details and non-sensitive photos for demos. Listings, reviews and display names are public.

Run npm run build to generate the site directory. Deploy from the project root using the Netlify CLI with netlify deploy --prod --no-build after linking a site. The netlify.toml file specifies the static and functions directories. No database credentials are needed for this deployment.

Run npm test to check both implementations. The shared rental-flow.js tests exercise account access, uploads, host permissions, reviews, wishlists and overlapping reservations. The hosted test uses a temporary Netlify Blobs emulator on your computer.

## Online hotel search

Enter a destination such as Kolkata in the search bar and select Search. The server sends the destination to Gemini for Google Maps place citations. If the optional GEMINI_API_KEY is absent, quota is exhausted or no citations are returned, the server queries OpenStreetMap via Photon. Each result links to its source. Map listings do not confirm room availability. Demo reservations apply only to the Wanderlust rental catalog.

Set GEMINI_API_KEY in the local .env file or the Netlify production environment. Keep it out of Git and browser code. The hosted function limits Gemini attempts to 20 per UTC day and pauses for an hour after HTTP 429. The local limit is per process.

### Search prototype

No additional API key is required for the demo. Search a destination and choose dates to see map-sourced hotel names with illustrative photos and simulated INR prices and room counts. The demo assumes two guests per room and adds a weekend surcharge. Use Book demo stay on an available hotel, sign in, and save it. Open Trips to review or cancel it. This never sends a reservation to a hotel.

### Optional hotel offers for specific dates

Set SERPAPI_KEY in the private .env file locally or in Netlify production environment variables and restart or redeploy. The server uses [SerpApi’s Booking.com search](https://serpapi.com/booking-api) for a destination and a 1–90 night date range, treating guests as adults in one room and defaulting to two adults. It requests INR and displays the returned currency, hotel photo, room information, prices and availability details when supplied. Results may be cached. Follow the property link to verify availability and complete booking on Booking.com.

Repeated identical requests reuse results for five minutes within a server instance. Without a key or when the API is unavailable, the app uses search prototype mode and offers an external link to check actual rates.

## SQLite booking records

The app uses SQLite through sql.js. Each booking stores a unique ID, account ID, property, check-in and check-out, guest count, rooms, total in INR and timestamps. Cancelling a demo booking keeps its history in Trips. Hotel bookings are private simulations. Different users can try the same hotel dates.

- Locally, bookings.sqlite is created in the project root. MongoDB still handles rental availability atomically. The app copies rental records into SQLite at startup and after booking changes. Keep the database file private.
- On Netlify, the function opens a private SQLite snapshot from Netlify Blobs. It imports the original catalog and bookings if the snapshot is missing, then persists the snapshot on the first successful change. Conditional writes reject concurrent stale changes. The old catalog is retained for recovery.
- The local and hosted databases are independent. Loading a complete snapshot is intended for small demos. A larger deployment should use a dedicated SQL server.

Inspect the local file with a SQLite viewer using this query.

```sql
SELECT name, check_in, check_out, guests, rooms, total_inr, created_at, cancelled_at
FROM bookings ORDER BY created_at DESC;
```

## Owner dashboard

Choose **Listings → Add hotel**. Enter a name, location, description, nightly INR price per room, guests per room and total room count. Select 1–5 JPEG, PNG or WebP photos (4 MB combined on Netlify, 8 MB locally). The first photo is the cover. Choose **Publish hotel** to add it to Explore. Editing with new photos replaces the gallery.

**Free today** shows rooms remaining out of total inventory. Each reservation holds rooms from check-in until checkout, and cancellation releases them. Prices multiply by rooms and nights. Inventory cannot drop below existing commitments. Set it to zero to pause an unbooked hotel. These are demo reservations within Wanderlust.

Everyone uses the same Log in form at /?login=1. After signing in, the owner chooses User page or Admin dashboard. The account menu and the dashboard header let the owner switch views. Logout ends the shared session. The owner can rename, suspend and restore regular accounts, edit or delete Wanderlust listings, and cancel current or future rental and demo hotel bookings. Suspension invalidates previous sessions. The owner profile is protected. A listing with an active or upcoming reservation cannot be deleted. Cancelled records remain in the booking history. External hotel search results are outside the managed catalog. Reviews and wishlists are read-only. Select a name to see related records, or search each table by ID, email, name or another displayed value. Sessions expire after 30 minutes.

Configure OWNER_EMAIL with the owner’s email address and set OWNER_HASH in the server environment using the salted scrypt value returned by passwordHash in src/owner.js. Use a unique random password and keep it in a password manager. Restart the local server and redeploy Netlify after changing the environment variable. Changing either setting invalidates prior owner sessions. Public signup never assigns owner privileges.

The dashboard reads each environment independently. Earlier Netlify accounts stored only a hash of the email address for lookup. Those addresses appear as “Not recorded” until the next successful sign-in. New registrations store the account email. The dashboard excludes password hashes, salts, session details, and API credentials.
