import {
  buildJamendoSearchParams,
  JAMENDO_TRACKS_URL,
  mapJamendoTracks,
  type ExternalMusicResult,
  type JamendoResponse,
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
  const query = requestUrl.searchParams.get("q")?.trim() || "";
  const tagIds = requestUrl.searchParams.get("tags")?.split(",").map((tag) => tag.trim()).filter(Boolean) || [];
  const params = buildJamendoSearchParams({ clientId, tagIds, query });
  const cacheKey = `${requestUrl.searchParams.get("q")?.trim() || ""}|${requestUrl.searchParams.get("tags") || ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return Response.json({ provider: "jamendo", clientId, results: cached.results });
  }
  if (cached) searchCache.delete(cacheKey);

  let data: JamendoResponse | null = null;
  let emptyData: JamendoResponse | null = null;
  let lastError = "Jamendo search failed";
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await fetch(`${JAMENDO_TRACKS_URL}?${params.toString()}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok) {
        const candidate = (await response.json()) as JamendoResponse;
        if (!candidate.headers?.status || candidate.headers.status === "success") {
          if ((candidate.results || []).length > 0) {
            data = candidate;
            break;
          }
          emptyData = candidate;
          lastError = "Jamendo temporarily returned no matching tracks";
        } else {
          lastError = candidate.headers.error_message || lastError;
        }
      } else {
        lastError = `Jamendo search failed with ${response.status}`;
      }
    } catch (error) {
      lastError = error instanceof Error ? `Jamendo search failed: ${error.message}` : lastError;
    }
    if (attempt < 5) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 200));
    }
  }

  data ||= emptyData;

  if (!data) {
    return Response.json(
      { error: lastError, results: [] },
      { status: 502 }
    );
  }

  const mappedResults = mapJamendoTracks(data);
  const downloadableResults = mappedResults.filter((item) => item.downloadable);
  const results = downloadableResults.slice(0, 10);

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
            upstreamCount: data.results?.length || 0,
            mappedCount: mappedResults.length,
            downloadableCount: downloadableResults.length,
            upstreamStatus: data.headers?.status || null,
            upstreamCode: data.headers?.code || null,
          },
        }
      : {}),
  });
}
