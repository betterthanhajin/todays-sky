export const DAY = 1440;
export const clampMinute = (value: number) => Math.min(DAY - 1, Math.max(0, Math.round(value)));
export const timeLabel = (minute: number) =>
  [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, "0")).join(":");

export function clockAt(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const value = (name: string) => parts.find(p => p.type === name)!.value;
  return {
    date: [value("year"), value("month"), value("day")].join("-"),
    minute: Number(value("hour")) * 60 + Number(value("minute")),
  };
}

export function parsePlace(params: URLSearchParams) {
  const values = [params.get("lat"), params.get("lng")];
  if (values.some(v => !v?.trim())) return null;
  const [lat, lng] = values.map(Number);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  return { lat: +lat.toFixed(2), lng: +lng.toFixed(2) };
}

function smooth(x: number) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// Prepare the chosen calendar day once, independent of the live clock.
// UTC minute bounds cover local dates from UTC-12 through UTC+14.
export function timelineForDate(date: string, zone: string) {
  const origin = Date.parse(date) / 60000;
  function offset(utc: number) {
    const local = clockAt(new Date(utc * 60000), zone);
    return Date.parse(local.date) / 60000 + local.minute - utc;
  }
  let low = origin - DAY, high = origin + 2 * DAY;
  const before = offset(low), after = offset(high);
  // If a transition is near this day, find its first UTC minute.
  if (before !== after) {
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (offset(mid) === before) low = mid;
      else high = mid;
    }
  }
  return (minute: number, backwards = false) => {
    // Prefer the first occurrence of an ambiguous wall time. Live mode
    // uses the actual instant, including the second occurrence.
    const first = origin + minute - before;
    if (first < high) return { minute, instant: first * 60000 };
    const second = origin + minute - after;
    if (second >= high) return { minute, instant: second * 60000 };
    // Skip nonexistent minutes in the direction of travel.
    const utc = backwards && low + before >= origin ? low : high;
    return { minute: utc + (utc === low ? before : after) - origin, instant: utc * 60000 };
  };
}

// Travel across a visible arc and return below the horizon. The rise and
// set instants are local to the location, even if the display is elsewhere.
function arc(minute: number, rise: number, set: number) {
  const span = (set - rise + DAY) % DAY || DAY / 2;
  const elapsed = (minute - rise + DAY) % DAY;
  const visible = elapsed <= span;
  const u = visible ? elapsed / span : (elapsed - span) / (DAY - span);
  return {
    x: 0.5 + (visible ? 1 : -1) * (u - 0.5) * 0.57,
    altitude: Math.sin(Math.PI * u) * (visible ? 1 : -1),
    distance: visible ? Math.min(elapsed, span - elapsed) : -Math.min(elapsed - span, DAY - elapsed),
    rising: visible ? u <= 0.5 : u > 0.5,
  };
}

export function sunlightAt(minute: number, sunrise: number, sunset: number) {
  const { x, altitude, distance, rising } = arc(minute, sunrise, sunset);
  const day = smooth((distance + 69) / 134);
  const label = distance < -66 ? "밤"
    : distance < -6 ? (rising ? "여명" : "저녁노을")
    : distance <= 6 ? (rising ? "일출" : "일몰")
    : distance < 65 ? (rising ? "아침" : "해질녘")
    : (rising && minute < 660) ? "오전" : minute > 840 ? "오후" : "한낮";
  return { x, altitude, day, rising, label };
}

export function moonAt(minute: number, rise: number, set: number) {
  const { x, altitude } = arc(minute, rise, set);
  return { x, altitude };
}

export interface Forecast {
  polar?: "day" | "night";
  cloud: number | null;
  weatherCode: number | null;
  hours: { minute: number; cloud: number; code: number }[];
}

export interface SkyData extends Forecast {
  date: string;
  zone: string;
  sunrise: string | null;
  sunset: string | null;
  moonrise: string | null;
  moonset: string | null;
  moonPhase: string | null;
  moonIllumination: number | null;
  phaseValue: number | null;
}

export function weatherAt(data: Forecast, preview: number | null) {
  const { hours, cloud, weatherCode } = data;
  if (!hours.length || preview === null) return { cloud, code: weatherCode };
  const index = hours.findIndex(h => h.minute > preview);
  const a = hours[index < 0 ? hours.length - 1 : Math.max(index - 1, 0)];
  const b = index < 0 ? a : hours[index];
  const blend = Math.max(0, Math.min(1, (preview - a.minute) / Math.max(1, b.minute - a.minute)));
  return { cloud: a.cloud + (b.cloud - a.cloud) * blend, code: blend < 0.5 ? a.code : b.code };
}

export function weatherText(code: number | null) {
  if (code === null) return "";
  if (code === 0) return "맑음";
  if (code <= 2) return "구름 조금";
  if (code === 3) return "흐림";
  if (code <= 48) return "안개";
  if (code <= 67) return "비";
  if (code <= 77) return "눈";
  if (code <= 82) return "소나기";
  if (code <= 86) return "눈";
  return "뇌우";
}

export function dragTime(origin: number, distance: number, width: number) {
  return clampMinute(width > 0 ? origin + distance / width * DAY : origin);
}

function polarLight(minute: number, polar: "day" | "night") {
  // An illustrative continuous path with no artificial sunrise at midnight.
  const angle = 2 * Math.PI * minute / DAY;
  const high = (1 - Math.cos(angle)) / 2;
  return polar === "day"
    ? { x: .5 - .3 * Math.sin(angle), altitude: .09 + .56 * high, day: .86 + .14 * high, label: "백야" }
    : { x: .5, altitude: -1, day: .12 * high, label: "극야" };
}

export function skyMoment(
  minute: number, preview: number | null, sunrise: number, sunset: number, data: Forecast | null,
  moonrise?: number | null, moonset?: number | null, phase?: number | null,
) {
  const solar = data?.polar ? polarLight(minute, data.polar) : sunlightAt(minute, sunrise, sunset);
  const lunar = moonrise != null && moonset != null
    ? moonAt(minute, moonrise, moonset) : moonAt(minute, sunset, sunrise);
  const weather = data ? weatherAt(data, preview) : { cloud: null, code: null };
  const { code, cloud } = weather;
  return {
    label: solar.label,
    weather: weatherText(code),
    frame: {
      sunX: solar.x, sunY: .252 + .5 * solar.altitude,
      moonX: lunar.x, moonY: .252 + .51 * lunar.altitude,
      day: solar.day,
      phase: phase ?? .48,
      cover: (cloud ?? 24) / 100,
      drift: minute / DAY,
      mist: code === 45 || code === 48 ? 1 : code !== null && code >= 51 ? .42 : 0,
    },
  };
}
