import {
  searchJamendoCatalog,
  type ExternalMusicResult,
} from "@/lib/audio/external-music";

export const runtime = "nodejs";

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const searchCache = new Map<string, { expiresAt: number; results: ExternalMusicResult[] }>();

function getJamendoClientId() {
  return process.env.JAMENDO_CLIENT_ID?.trim() || "";
}

export async function GET(request: Request) {
  const clientId = getJamendoClientId();
  if (!clientId) {
    return Response.json(
      {
        error: "JAMENDO_CLIENT_ID is not configured",
        results: [],
      },
      { status: 503 }
    );
  }

  const requestUrl = new URL(request.url);
  const tagIds = requestUrl.searchParams.get("tags")?.split(",").map((tag) => tag.trim()).filter(Boolean) || [];
  const cacheKey = `${requestUrl.searchParams.get("q")?.trim() || ""}|${requestUrl.searchParams.get("tags") || ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return Response.json({ provider: "jamendo", clientId, results: cached.results });
  }
  if (cached) searchCache.delete(cacheKey);

  let results: ExternalMusicResult[] = [];
  try {
    results = await searchJamendoCatalog({
      clientId,
      tagIds,
      signal: AbortSignal.timeout(25_000),
    });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? `Jamendo search failed: ${error.message}` : "Jamendo search failed",
        results: [],
      },
      { status: 502 }
    );
  }

  if (results.length > 0) {
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      results,
    });
  }

  return Response.json({
    provider: "jamendo",
    clientId,
    results,
    ...(requestUrl.searchParams.get("debug") === "1"
      ? {
          diagnostics: {
            strategy: "chart-hydration",
            selectedTagCount: tagIds.length,
            resultCount: results.length,
          },
        }
      : {}),
  });
}
