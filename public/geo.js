// Places, sun times and weather helpers for the trip map and the day weather.
// Coordinates come from OpenStreetMap (Nominatim) lookups and are accurate to a few hundred metres –
// enough for an overview map. "Navigate" buttons always use the place NAME, so directions stay exact.

export const TOWN_GEO = {
  Sigiriya: [7.9567, 80.7599], Dambulla: [7.8566, 80.6485], Kandy: [7.2931, 80.635], 'Nuwara Eliya': [6.9716, 80.7663], Ella: [6.8736, 81.049],
  Hiriketiya: [5.9643, 80.7076], Mirissa: [5.9483, 80.4716], Weligama: [5.9688, 80.4252], Ahangama: [5.9735, 80.3623], Unawatuna: [6.0082, 80.2444],
  Galle: [6.0328, 80.215], Hikkaduwa: [6.1347, 80.0997], Colombo: [6.9389, 79.8542],
};

// keyed by the lower-case "map" text of an itinerary stop
export const PLACE_GEO = {
  'bandaranaike international airport': [7.1789, 79.8857], 'sigiriya': [7.9567, 80.7599], 'pidurangala rock': [7.9661, 80.7617],
  'dambulla royal cave temple': [7.8566, 80.6485], 'kandy': [7.2931, 80.635], 'temple of the sacred tooth relic': [7.2936, 80.6413],
  'ambuluwawa tower': [7.1615, 80.5474], 'ramboda falls': [7.0557, 80.699], 'mackwoods labookellie tea centre': [7.0242, 80.7194],
  'nuwara eliya': [6.9716, 80.7663], 'ella': [6.8736, 81.049], 'nine arches bridge': [6.876, 81.0616], 'ravana falls': [6.8412, 81.0551],
  'little adams peak': [6.8651, 81.063], 'ravana pool club ella': [6.8683, 81.0597], 'hiriketiya beach': [5.9643, 80.7076],
  'blue beach island nilwella': [5.9608, 80.7197], 'parrot rock mirissa': [5.9416, 80.4623], 'weligama beach': [5.9688, 80.4252],
  'taprobane island weligama': [5.9679, 80.4258], 'ahangama': [5.9735, 80.3623], 'secret beach ahangama': [5.9676, 80.3713],
  'unawatuna beach': [6.0082, 80.2444], 'galle': [6.0328, 80.215], 'galle dutch fort': [6.0305, 80.2169], 'hikkaduwa beach': [6.1347, 80.0997],
  'colombo': [6.9389, 79.8542], 'gangaramaya temple': [6.9166, 79.8567], 'pettah market colombo': [6.9363, 79.85],
  'independence memorial hall colombo': [6.9041, 79.8676], 'galle face green': [6.925, 79.8445],
};

// rough late-December daily high / low (°C) – shown until a live forecast exists (it opens 16 days ahead)
export const TYPICAL = {
  Sigiriya: [30, 22], Dambulla: [30, 22], Kandy: [28, 19], 'Nuwara Eliya': [20, 9], Ella: [25, 17], Hiriketiya: [30, 25], Mirissa: [30, 25],
  Weligama: [30, 25], Ahangama: [30, 25], Unawatuna: [30, 25], Galle: [30, 25], Hikkaduwa: [30, 25], Colombo: [31, 24],
};

export const inSriLanka = (lat, lng) => lat > 5.5 && lat < 10 && lng > 79.3 && lng < 82.2;

// pull "lat,lng" out of a pasted Google Maps link or plain coordinates; null if there isn't one
export function geoFromText(t) {
  let s = String(t || ''); try { s = decodeURIComponent(s); } catch {}
  s = s.replace(/\+/g, ' ');
  const m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/)
    || s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
  if (!m) return null;
  const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
  return inSriLanka(lat, lng) ? [lat, lng] : null;
}

// sunrise & sunset for a calendar date (YYYY-MM-DD) at a place – calculated, so it works offline and for any date.
// Returns Date objects (UTC instants) or null (polar day/night).  Method: NOAA/Wikipedia "sunrise equation".
export function sunTimes(iso, lat, lon) {
  const rad = Math.PI / 180, [y, m, d] = iso.split('-').map(Number);
  const jd = Date.UTC(y, m - 1, d) / 864e5 + 2440587.5;          // Julian date at 00:00 UTC of that day
  const n = Math.ceil(jd - 2451545.0 + 0.0008);                   // days since J2000
  const Js = n - lon / 360;                                       // mean solar time at this longitude
  const M = (357.5291 + 0.98560028 * Js) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const lam = (M + C + 180 + 102.9372) % 360;                     // ecliptic longitude
  const Jt = 2451545.0 + Js + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lam * rad); // solar transit
  const sd = Math.sin(lam * rad) * Math.sin(23.4397 * rad), dec = Math.asin(sd);
  const cw = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sd) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cw < -1 || cw > 1) return null;
  const w = Math.acos(cw) / rad, toDate = J => new Date((J - 2440587.5) * 864e5);
  return { rise: toDate(Jt - w / 360), set: toDate(Jt + w / 360) };
}

// WMO weather code -> [emoji, words]
export function wmo(c) {
  if (c === 0) return ['☀️', 'Sunny'];
  if (c <= 2) return ['⛅', 'Partly cloudy'];
  if (c === 3) return ['☁️', 'Cloudy'];
  if (c <= 48) return ['🌫️', 'Foggy'];
  if (c <= 57) return ['🌦️', 'Drizzle'];
  if (c <= 67) return ['🌧️', 'Rain'];
  if (c === 80) return ['🌦️', 'Showers'];
  if (c <= 82) return ['🌧️', 'Heavy showers'];
  if (c >= 95) return ['⛈️', 'Thunderstorms'];
  return ['🌥️', 'Mixed'];
}
