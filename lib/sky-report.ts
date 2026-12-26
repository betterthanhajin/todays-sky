import type { SkyData } from "./sky-time";

interface SunResponse {
  status?: string;
  results?: {
    date?: string; timezone?: string; sunrise?: string; sunset?: string;
    moonrise?: string; moonset?: string; moon_phase?: string;
    moon_phase_value?: number; moon_illumination?: number; sun_status?: string;
  };
}

interface WeatherResponse {
  timezone?: string;
  current?: { time?: number; cloud_cover?: number; weather_code?: number };
  daily?: { sunrise?: number[]; sunset?: number[]; daylight_duration?: number[] };
  hourly?: { time?: number[]; cloud_cover?: number[]; weather_code?: number[] };
}

function valid(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
}

function localDate(value: number | string | undefined) {
  if (typeof value === "number" && Number.isFinite(value)) value *= 1000;
  else if (typeof value !== "string") return null;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? instant : null;
}

function formatter(zone?: string) {
  if (typeof zone !== "string" || !zone) return null;
  try {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
  } catch { return null; }
}

// Keep the other provider usable when either one times out or returns partial data.
export function reportFrom(sun?: SunResponse | null, weather?: WeatherResponse | null): SkyData | null {
  const astro = sun?.status === "OK" ? sun.results : undefined;
  const zone = formatter(weather?.timezone) ? weather!.timezone : astro?.timezone;
  const local = formatter(zone);
  if (!local || !zone) return null;
  const wxRise = localDate(weather?.daily?.sunrise?.[0]);
  const wxSet = localDate(weather?.daily?.sunset?.[0]);
  const dateOf = (time: Date) => local.format(time).slice(0, 10);
  const today = localDate(weather?.current?.time) ?? wxRise;
  const sameDate = !today || dateOf(today) === astro?.date;
  const current = sameDate ? astro : undefined;
  const rise = localDate(current?.sunrise);
  const set = localDate(current?.sunset);
  const validSolar = rise && set && set > rise && dateOf(rise) === dateOf(set);
  const start = validSolar ? rise : wxRise;
  const end = validSolar ? set : wxSet;
  // At the poles one provider returns nulls and the other may return
  // midnight for both events. Only an explicit status or duration is evidence.
  const seconds = weather?.daily?.daylight_duration?.[0];
  const polar = current?.sun_status === "midnight_sun" ? "day"
    : current?.sun_status === "polar_night" ? "night"
    : !validSolar && seconds === 0 ? "night"
    : !validSolar && seconds === 86400 ? "day" : undefined;
  const pair = start && end && end > start && dateOf(start) === dateOf(end);
  if (!polar && !pair) return null;
  const date = polar ? (today ? dateOf(today) : current?.date) : start && dateOf(start);
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const hourly = weather?.hourly;
  const hours: SkyData["hours"] = [];
  if (Array.isArray(hourly?.time)) {
    for (const [i, ts] of hourly.time.entries()) {
      const cloud = hourly.cloud_cover?.[i], code = hourly.weather_code?.[i];
      const instant = localDate(ts);
      if (!instant || !valid(cloud, 100) || !valid(code, 99)) continue;
      const stamp = local.format(instant);
      if (!stamp.startsWith(date)) continue;
      const minute = Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));
      if (minute <= (hours.at(-1)?.minute ?? -1) || !Number.isInteger(minute)) continue;
      hours.push({ minute, cloud, code });
    }
  }
  const cloud = weather?.current?.cloud_cover, code = weather?.current?.weather_code;
  return {
    zone, date, polar,
    sunrise: !polar && start ? start.toISOString() : null,
    sunset: !polar && end ? end.toISOString() : null,
    moonrise: localDate(current?.moonrise)?.toISOString() ?? null,
    moonset: localDate(current?.moonset)?.toISOString() ?? null,
    moonPhase: typeof current?.moon_phase === "string" ? current.moon_phase : null,
    moonIllumination: valid(current?.moon_illumination, 100) ? current.moon_illumination : null,
    phaseValue: valid(current?.moon_phase_value, 1) ? current.moon_phase_value : null,
    cloud: valid(cloud, 100) ? cloud : null,
    weatherCode: valid(code, 99) ? code : null,
    hours,
  };
}
