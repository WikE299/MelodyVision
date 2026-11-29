import { getMusicSearchTags, type ExternalMusicResult } from "@/lib/audio/external-music";

export const runtime = "nodejs";

const JAMENDO_TRACKS_URL = "https://api.jamendo.com/v3.0/tracks/";
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const searchCache = new Map<string, { expiresAt: number; results: ExternalMusicResult[] }>();

interface JamendoTrack {
  id?: string;
  name?: string;
  duration?: number;
  artist_name?: string;
  album_name?: string;
  license_ccurl?: string;
  audio?: string;
  audiodownload?: string;
  audiodownload_allowed?: boolean;
  shareurl?: string;
  album_image?: string;
  image?: string;
  musicinfo?: {
    tags?: {
      genres?: string[];
      instruments?: string[];
      vartags?: string[];
    };
  };
}

interface JamendoResponse {
  headers?: {
    status?: string;
    code?: number;
    error_message?: string;
  };
  results?: JamendoTrack[];
}

function getJamendoClientId() {
  return process.env.JAMENDO_CLIENT_ID?.trim() || "";
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function buildJamendoParams(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.trim() || "";
  const tagIds = url.searchParams.get("tags")?.split(",").map((tag) => tag.trim()).filter(Boolean) || [];
  const selectedTags = getMusicSearchTags(tagIds);
  const fuzzyTags = unique(selectedTags.flatMap((tag) => tag.jamendoTags || []));
  const speeds = unique(selectedTags.map((tag) => tag.speed || ""));
  const vocalModes = unique(selectedTags.map((tag) => tag.vocalinstrumental || ""));

  const params = new URLSearchParams({
    client_id: getJamendoClientId(),
    format: "json",
    limit: "50",
    include: "licenses musicinfo",
    audioformat: "mp31",
    audiodlformat: "mp31",
    imagesize: "200",
    groupby: "artist_id",
    durationbetween: "20_420",
  });

  if (query) params.set("search", query);
  if (fuzzyTags.length > 0) params.set("fuzzytags", fuzzyTags.join(" "));
  if (speeds.length > 0) params.set("speed", speeds.join(" "));
  if (vocalModes.length === 1) params.set("vocalinstrumental", vocalModes[0]);
  if (!query && fuzzyTags.length === 0) params.set("featured", "1");

  return params;
}

function mapTrack(track: JamendoTrack): ExternalMusicResult | null {
  if (!track.id || !track.name || !track.artist_name || !track.audio) return null;

  const tags = unique([
    ...(track.musicinfo?.tags?.genres || []),
    ...(track.musicinfo?.tags?.instruments || []),
    ...(track.musicinfo?.tags?.vartags || []),
  ]).slice(0, 8);

  return {
    id: track.id,
    provider: "jamendo",
    title: track.name,
    artist: track.artist_name,
    album: track.album_name || undefined,
    durationSeconds: Number(track.duration || 0),
    tags,
    license: track.license_ccurl ? "Creative Commons" : "Jamendo",
    licenseUrl: track.license_ccurl || undefined,
    sourceUrl: track.shareurl || `https://www.jamendo.com/track/${track.id}`,
    artworkUrl: track.album_image || track.image || undefined,
    previewUrl: track.audio,
    downloadable: Boolean(track.audiodownload_allowed && track.audiodownload),
  };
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

  const params = buildJamendoParams(request);
  const requestUrl = new URL(request.url);
  const cacheKey = `${requestUrl.searchParams.get("q")?.trim() || ""}|${requestUrl.searchParams.get("tags") || ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return Response.json({ provider: "jamendo", results: cached.results });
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

  const mappedResults = (data.results || [])
    .map(mapTrack)
    .filter((item): item is ExternalMusicResult => Boolean(item));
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
