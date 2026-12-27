import { getMoonIllumination, getMoonPosition, getPosition, getTimes } from "suncalc";
import type { Observer } from "./sky-stars";
import { clockAt, DAY, skyMoment, timelineForDate, type Forecast } from "./sky-time.ts";

export const minYear = 1900;
export const maxYear = 2100;
export const firstNight = 22 * 60;

const pad = (value: number) => String(value).padStart(2, "0");
export const isoDay = (year: number, month: number, day: number) => [year, pad(month), pad(day)].join("-");
export const monthDays = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function seasonsFor(year: number, south: boolean) {
  return ["봄", "여름", "가을", "겨울"].map((name, index) => {
    const month = (3 + index * 3 + (south ? 6 : 0)) % 12 + 1;
    return { name, month, date: isoDay(year, month, 15) };
  });
}

export function moveMonth(date: string, delta: number) {
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1 + delta, 1));
  const y = start.getUTCFullYear(), m = start.getUTCMonth() + 1;
  if (y < minYear || y > maxYear) return date;
  return isoDay(y, m, Math.min(day, monthDays(y, m)));
}

export function dayTimeline(date: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const [y, m, d] = date.split("-").map(Number);
  if (y < minYear || y > maxYear || m < 1 || m > 12 || d < 1 || d > monthDays(y, m)) return null;
  const resolve = timelineForDate(date, zone);
  // A date line shift can erase an entire civil day, e.g. Apia on 2011-12-30.
  if (resolve(0).minute >= DAY) return null;
  return (minute: number, backwards = false) => {
    const selected = resolve(minute, backwards);
    return selected.minute >= DAY ? resolve(minute, true) : selected;
  };
}

type Location = Pick<Observer, "lat" | "lng">;

export function clearDay(date: string, zone: string, { lat, lng }: Location,
  resolve = timelineForDate(date, zone)) {
  // SunCalc takes an east-positive offset. Use the selected city's local noon,
  // then translate each actual event separately in case the offset changed.
  const noon = resolve(720).instant;
  const offset = (Date.parse(date + "T12:00:00Z") - noon) / 60000;
  const sun = getTimes(new Date(noon), lat, lng, 0, offset);
  function localMinute(event: Date | null) {
    if (!event) return null;
    const local = clockAt(event, zone);
    return local.date === date ? local.minute : null;
  }
  const polar: Forecast["polar"] = sun.alwaysUp ? "day" : sun.alwaysDown ? "night" : undefined;
  return { sunrise: localMinute(sun.sunrise), sunset: localMinute(sun.sunset), polar };
}

type ClearDay = ReturnType<typeof clearDay>;
const sin = (degrees: number) => Math.sin(degrees * Math.PI / 180);

export function clearMoment({ sunrise, sunset, polar }: ClearDay, observer: Observer, minute: number) {
  const { lat, lng, instant } = observer;
  const when = new Date(instant);
  const moon = getMoonPosition(when, lat, lng);
  const clear = { cloud: 0, weatherCode: null, hours: [], polar };
  const moment = skyMoment(minute, minute, sunrise ?? 0, sunset ?? DAY - 1, clear);
  const frame = moment.frame;
  frame.phase = getMoonIllumination(when).phase;
  frame.moonX = .5 - .29 * sin(moon.azimuth);
  frame.moonY = .252 + .51 * sin(moon.altitude);

  // Near the polar circle a civil day may contain only a sunrise, only
  // a sunset or a sunset just after midnight. Never draw a made-up event.
  if (!polar && (sunrise === null || sunset === null || sunset <= sunrise)) {
    const { altitude, azimuth } = getPosition(when, lat, lng);
    const light = Math.min(1, Math.max(0, (altitude + 10) / 20));
    frame.day = light * light * (3 - 2 * light);
    frame.sunX = .5 - .29 * sin(azimuth);
    frame.sunY = .252 + .5 * sin(altitude);
    moment.label = minute === sunrise ? "일출" : minute === sunset ? "일몰"
      : altitude < -8 ? "밤" : altitude < 0 ? (azimuth < 180 ? "여명" : "저녁노을") : "낮";
  }
  return { ...moment, frame: { ...frame, cloudless: true } };
}
