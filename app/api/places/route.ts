import { findPlaces, queryText } from "@/lib/sky-places";

export async function GET(request: Request) {
  const query = queryText(new URL(request.url).searchParams.get("q"));
  if (!query) return Response.json({ results: [] }, { status: 400 });
  try {
    const results = await findPlaces(query);
    return Response.json({ results }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "지명을 검색하지 못했어요." }, { status: 503 });
  }
}
