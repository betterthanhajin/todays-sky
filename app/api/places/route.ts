import { findPlaceById, findPlaces, placeQueryId, queryText } from "@/lib/sky-places";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    if (params.has("id")) {
      const id = placeQueryId(params);
      if (id === null) return Response.json({ place: null }, { status: 400 });
      const place = await findPlaceById(id);
      if (!place) return Response.json({ place: null }, { status: 404 });
      return Response.json({ place }, { headers: { "Cache-Control": "public, max-age=3600" } });
    }
    const query = queryText(params.get("q"));
    if (!query) return Response.json({ results: [] }, { status: 400 });
    const results = await findPlaces(query);
    return Response.json({ results }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "지명을 검색하지 못했어요." }, { status: 503 });
  }
}
