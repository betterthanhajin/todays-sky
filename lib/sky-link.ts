import type { SkyPlace } from "./sky-places";
import { dayTimeline, maxYear, minYear } from "./sky-calendar.ts";
import { clockAt, DAY } from "./sky-time.ts";

export type SkyLink = { id: number; instant: number; guides: boolean };
export type SharedSky = Omit<SkyLink, "id"> & { place: SkyPlace; date: string; minute: number };

// Allow a day on either end for time zones across the international date line.
// The exact calendar range is checked again in the selected city's zone.
const earliest = Date.UTC(minYear, 0, 0);
const latest = Date.UTC(maxYear + 1, 0, 2);

function valid({ id, instant, guides }: SkyLink) {
  return Number.isInteger(id) && id > 0 && id < 100_000_000 && typeof guides === "boolean"
    && Number.isInteger(instant) && instant % 60000 === 0 && instant >= earliest && instant < latest;
}

export function readSkyLink(hash: string): SkyLink | null {
  if (hash.length > 26) return null;
  const match = /^#sky=([1-9]\d{0,7})\.(0|-?[1-9]\d{0,7})\.([01])$/.exec(hash);
  if (!match) return null;
  const link = { id: Number(match[1]), instant: Number(match[2]) * 60000, guides: match[3] === "1" };
  return valid(link) ? link : null;
}

// The fragment contains only a catalogue reference, UTC minute and guide flag.
// Never inherit tracking parameters, a globe deep link or device coordinates.
export function skyLinkURL(page: string, link: SkyLink) {
  if (!valid(link)) return null;
  const url = new URL("/", page);
  url.hash = "sky=" + [link.id, link.instant / 60000, Number(link.guides)].join(".");
  return url.href;
}

export function resolveSkyLink(link: SkyLink, place: SkyPlace | null): SharedSky | null {
  if (!place || place.id !== link.id || !valid(link) || !place.zone) return null;
  try {
    // Converting the instant directly preserves the second occurrence of a
    // repeated hour. Reconstructing it from clock labels would lose an hour.
    const { date, minute } = clockAt(new Date(link.instant), place.zone);
    if (!dayTimeline(date, place.zone)) return null;
    return { place, date, minute, instant: link.instant, guides: link.guides };
  } catch {
    return null;
  }
}

export function skyInCity(place: SkyPlace, date: string, minute: number, guides: boolean) {
  if (!Number.isInteger(minute) || minute < 0 || minute >= DAY || !place.zone) return null;
  try {
    const resolved = dayTimeline(date, place.zone)?.(minute);
    if (!resolved || resolved.minute !== minute) return null;
    return resolveSkyLink({ id: place.id, instant: resolved.instant, guides }, place);
  } catch {
    return null;
  }
}
