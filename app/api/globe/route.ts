import { globeCities, nearestPlace } from "@/lib/sky-places";
import { parsePlace } from "@/lib/sky-time";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    if (!params.has("lat") && !params.has("lng")) {
      return Response.json({ cities: await globeCities() }, {
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    }
    const point = parsePlace(params);
    if (!point) return Response.json({ error: "좌표를 확인해 주세요." }, { status: 400 });
    const match = await nearestPlace(point.lat, point.lng);
    return Response.json({ match }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "도시 정보를 불러오지 못했어요." }, { status: 503 });
  }
}
