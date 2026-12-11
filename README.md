# Sri Lanka trip app

Live-editable trip planner for the 5 of us: itinerary, stays (with Airbnb links), must-try food and things to do per place, expenses with splits and who-owes-whom, and to-dos with calendar reminders.

## Run locally
```bash
cd ~/Documents/SriLanka/trip-app
npm start            # local Cloudflare runtime + local D1 → http://localhost:8787
```
Local data lives in `.wrangler/`. To copy live data down, use `npx wrangler d1 export DB --remote --output=backup.sql`.

## How it works
- `worker/index.js`: the API (D1 storage, Google sign-in, permissions, daily exchange rates)
- `worker/auth.js`: checks Google ID tokens and signs session cookies
- `public/validate.js`: input rules shared by the browser and the server
- `public/app.js` + `styles.css`: the app
- Permissions: everyone can add anything; only the person who added an entry, or an admin (`ADMINS` in wrangler.toml), can edit or delete it. Shared ticks ("we went" on food, "done" on places) anyone can toggle. To-dos: the assignee can tick. Essentials: each person ticks only themselves. Private sections (`outfits`, `packing`) are only ever sent to their owner, and not even admins can see them.
- Exchange rates: each LKR/USD expense stores the rate of its date (fawazahmed0 currency-api). Future-dated expenses use the latest rate and update automatically once the day arrives.

## Deploy to Cloudflare (free)
Run everything from `~/Documents/SriLanka/trip-app`.
1. Create a free account at https://dash.cloudflare.com
2. `npx wrangler login` (approve in the browser)
3. `npx wrangler whoami` (check it shows your account)
4. `npx wrangler d1 create srilanka-trip-db` → copy the `database_id` into `wrangler.toml`
5. `npx wrangler d1 execute DB --remote --file=worker/schema.sql`
6. `npm run cf:export` then `npx wrangler d1 execute DB --remote --file=worker/data.sql` (copies your current data)
7. Put the emails in `wrangler.toml` → `PEOPLE_EMAILS = "a@gmail.com=Varun, b@gmail.com=Vaibhav, ..."` and the Google `GOOGLE_CLIENT_ID`
8. One time: `openssl rand -base64 32 | npx wrangler secret put SESSION_SECRET` (encrypted key that signs login cookies)
9. `npx wrangler deploy` → prints the link

Login: "Sign in with Google". The Worker checks Google's signature, then the email against PEOPLE_EMAILS, then gives a signed 30-day cookie.
Add a friend: add their email to PEOPLE_EMAILS and run `npx wrangler deploy`.

Updates later: just `npx wrangler deploy` (data is kept). Undo a bad update: `npx wrangler rollback`.
Test the Cloudflare version locally: `npx wrangler d1 execute DB --local --file=worker/schema.sql`, `npm run cf:export`, `npx wrangler d1 execute DB --local --file=worker/data.sql`, then `npm run cf:dev` → http://localhost:8787

## Data updates (run once each)
- `npm run migrate:002`: Vibhu paid the 4 flights, removes placeholder restaurants, locks the agreed booking rates, adds essentials and Varun's outfits
- `npm run migrate:003`: file uploads table, grouped essentials list (38 items), Ravana Pool Club NYE stop + booking to-do
- `npm run migrate:004`: Ravana expense becomes "Party & entry"
- Activity log (admin only): table `activity` is created automatically on first request; keeps the last ~3000 events.
- `npm run migrate:005`: removes the old "Things to do" starter list (it is now built from the itinerary)

## Offline, weather & map
- **Offline**: `public/sw.js` saves the app, your data and every ticket on the phone (network-first, so you always get the newest copy when you have signal). Sign-out wipes the saved data. Editing needs signal.
- **Weather**: live forecast from Open-Meteo (free, 16 days ahead; shown automatically once a trip day is in range, otherwise "typical late-December" values). Sunrise/sunset are calculated on the phone (`public/geo.js`), so they work offline and for any date.
- **Map** (Explore → Map): Leaflet (vendored in `public/vendor/leaflet`) + free OpenStreetMap tiles + free OSRM road routes (dashed straight lines if OSRM is unreachable). Place coordinates live in `public/geo.js` (`PLACE_GEO`); a stop's "Place for Google Maps" can be a place name or a pasted Google Maps link/coordinates for an exact pin.
