import { NextRequest, NextResponse } from "next/server";

// GET /api/sky?lat=37.32&lng=126.83
// 일출일몰(sunrisesunset.io)과 현재 날씨(open-meteo)를 서버에서 한 번에 받아 합친다.
// 둘 다 키 불필요. CORS·캐시를 서버에서 통제하려고 route로 감쌈.
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = searchParams.get("lat");
  const lng = searchParams.get("lng");

  if (!lat || !lng) {
    return NextResponse.json({ error: "lat/lng가 필요해요" }, { status: 400 });
  }

  try {
    const [sunRes, wxRes] = await Promise.all([
      fetch(
        `https://api.sunrisesunset.io/json?lat=${lat}&lng=${lng}&formatted=0`,
        { next: { revalidate: 3600 } } // 일출일몰은 하루 고정 → 1시간 캐시
      ),
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=cloud_cover,weather_code`,
        { next: { revalidate: 600 } } // 날씨는 자주 바뀜 → 10분 캐시
      ),
    ]);

    const sun = await sunRes.json();
    const wx = await wxRes.json();

    if (sun.status !== "OK") {
      return NextResponse.json({ error: "일출일몰 조회 실패" }, { status: 502 });
    }

    const r = sun.results;
    const cur = wx.current ?? {};

    return NextResponse.json({
      sunrise: r.sunrise,                       // ISO 8601
      sunset: r.sunset,
      moonPhase: r.moon_phase,                  // 예: "Waning Gibbous"
      moonIllumination: r.moon_illumination,    // 0~100
      cloud: typeof cur.cloud_cover === "number" ? cur.cloud_cover : 0, // 0~100
      weatherCode: cur.weather_code ?? 0,       // WMO 코드
    });
  } catch {
    return NextResponse.json({ error: "네트워크 오류" }, { status: 502 });
  }
}