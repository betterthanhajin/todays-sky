import { NextRequest, NextResponse } from "next/server";
import { clockAt, parsePlace } from "@/lib/sky-time";
import { reportFrom } from "@/lib/sky-report";

async function read(url: URL, fresh = false) {
  try {
    const response = await fetch(url, {
      ...fresh ? { cache: "no-store" } : { next: { revalidate: 600 } },
      signal: AbortSignal.timeout(5200),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const place = parsePlace(req.nextUrl.searchParams);
  if (!place) return NextResponse.json({ error: "위치 정보를 확인해 주세요." }, { status: 400 });

  const lat = String(place.lat), lng = String(place.lng);
  const sun = new URL("https://api.sunrisesunset.io/json");
  sun.search = new URLSearchParams({ lat, lng, formatted: "0" }).toString();
  const forecast = new URL("https://api.open-meteo.com/v1/forecast");
  forecast.search = new URLSearchParams({
    latitude: lat, longitude: lng, timezone: "auto", timeformat: "unixtime",
    current: "cloud_cover,weather_code", hourly: "cloud_cover,weather_code",
    forecast_days: "1", daily: "sunrise,sunset,daylight_duration",
  }).toString();

  const load = async (fresh: boolean) =>
    reportFrom(...await Promise.all([read(sun, fresh), read(forecast, fresh)]));
  let report = await load(false);
  // A ten-minute provider cache may still refer to yesterday when a city
  // crosses midnight. Retry once without it, keeping stale data on failure.
  if (report && clockAt(new Date(), report.zone).date !== report.date) {
    report = await load(true) ?? report;
  }
  if (!report) return NextResponse.json({ error: "하늘 정보를 불러오지 못했어요." }, { status: 502 });
  return NextResponse.json(report, { headers: { "Cache-Control": "private, no-store" } });
}
