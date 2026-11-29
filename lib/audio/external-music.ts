export type ExternalMusicProvider = "jamendo";
export const JAMENDO_TRACKS_URL = "https://api.jamendo.com/v3.0/tracks/";
export const JAMENDO_CHART_TRACKS_URL = "https://api.jamendo.com/v3.0/charts/track/";
export const JAMENDO_ALBUM_TRACKS_URL = "https://api.jamendo.com/v3.0/albums/tracks/";

export interface ExternalMusicResult {
  id: string;
  provider: ExternalMusicProvider;
  title: string;
  artist: string;
  album?: string;
  durationSeconds: number;
  tags: string[];
  license: string;
  licenseUrl?: string;
  sourceUrl: string;
  artworkUrl?: string;
  previewUrl: string;
  downloadable: boolean;
}

export interface JamendoTrack {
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

export interface JamendoResponse {
  headers?: {
    status?: string;
    code?: number;
    error_message?: string;
  };
  results?: JamendoTrack[];
}

interface JamendoChartResponse {
  headers?: JamendoResponse["headers"];
  results?: Array<{ id?: string | number }>;
}

interface JamendoAlbumTrack {
  id?: string;
  name?: string;
  duration?: number | string;
  license_ccurl?: string;
  audio?: string;
  audiodownload?: string;
  audiodownload_allowed?: boolean;
}

interface JamendoAlbumTracksResponse {
  headers?: JamendoResponse["headers"];
  results?: Array<{
    id?: string;
    name?: string;
    artist_name?: string;
    image?: string;
    tracks?: JamendoAlbumTrack[];
  }>;
}

export function getExternalMusicPlaybackUrl(trackId: string, sourceUrl?: string): string {
  const id = encodeURIComponent(trackId);
  return sourceUrl
    ? `/api/music/download?id=${id}&source=${encodeURIComponent(sourceUrl)}`
    : `/api/music/download?id=${id}`;
}

export interface MusicSearchTag {
  id: string;
  label: string;
  group: "mood" | "style" | "timbre" | "rhythm";
  jamendoTags?: string[];
  chartTag: string;
  speed?: "verylow" | "low" | "medium" | "high" | "veryhigh";
  vocalinstrumental?: "vocal" | "instrumental";
}

export const MUSIC_SEARCH_TAGS: MusicSearchTag[] = [
  { id: "calm", label: "宁静", group: "mood", chartTag: "chillout", jamendoTags: ["relaxing", "calm"] },
  { id: "intense", label: "激烈", group: "mood", chartTag: "energetic", jamendoTags: ["energetic", "epic"] },
  { id: "sad", label: "悲伤", group: "mood", chartTag: "sad", jamendoTags: ["sad", "melancholic"] },
  { id: "happy", label: "欢快", group: "mood", chartTag: "happy", jamendoTags: ["happy", "fun"] },
  { id: "mysterious", label: "神秘", group: "mood", chartTag: "ambient", jamendoTags: ["mysterious", "dark"] },
  { id: "classical", label: "古典", group: "style", chartTag: "classical", jamendoTags: ["classical"] },
  { id: "jazz", label: "爵士", group: "style", chartTag: "jazz", jamendoTags: ["jazz"] },
  { id: "electronic", label: "电子", group: "style", chartTag: "electronic", jamendoTags: ["electronic"] },
  { id: "folk", label: "民谣", group: "style", chartTag: "folk", jamendoTags: ["folk"] },
  { id: "ambient", label: "氛围", group: "style", chartTag: "ambient", jamendoTags: ["ambient"] },
  { id: "cinematic", label: "电影感", group: "style", chartTag: "emotional", jamendoTags: ["soundtrack", "cinematic"] },
  { id: "instrumental", label: "器乐", group: "timbre", chartTag: "classical", vocalinstrumental: "instrumental" },
  { id: "vocal", label: "人声", group: "timbre", chartTag: "pop", vocalinstrumental: "vocal" },
  { id: "piano", label: "钢琴", group: "timbre", chartTag: "classical", jamendoTags: ["piano"] },
  { id: "strings", label: "弦乐", group: "timbre", chartTag: "classical", jamendoTags: ["strings"] },
  { id: "orchestral", label: "管弦", group: "timbre", chartTag: "classical", jamendoTags: ["orchestral"] },
  { id: "slow", label: "慢速", group: "rhythm", chartTag: "chillout", speed: "low" },
  { id: "medium", label: "中速", group: "rhythm", chartTag: "pop", speed: "medium" },
  { id: "fast", label: "快速", group: "rhythm", chartTag: "energetic", speed: "high" },
  { id: "groove", label: "律动明显", group: "rhythm", chartTag: "funk", jamendoTags: ["groove"] },
];

export const MUSIC_SEARCH_TAG_GROUPS: Array<{
  id: MusicSearchTag["group"];
  label: string;
}> = [
  { id: "mood", label: "情绪" },
  { id: "style", label: "风格" },
  { id: "timbre", label: "声音形态" },
  { id: "rhythm", label: "节奏" },
];

export function getMusicSearchTags(tagIds: string[]): MusicSearchTag[] {
  const selected = new Set(tagIds);
  return MUSIC_SEARCH_TAGS.filter((tag) => selected.has(tag.id));
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

export function buildJamendoSearchParams({
  clientId,
  tagIds,
  query = "",
}: {
  clientId: string;
  tagIds: string[];
  query?: string;
}) {
  const selectedTags = getMusicSearchTags(tagIds);
  const fuzzyTags = unique(selectedTags.flatMap((tag) => tag.jamendoTags || []));
  const speeds = unique(selectedTags.map((tag) => tag.speed || ""));
  const vocalModes = unique(selectedTags.map((tag) => tag.vocalinstrumental || ""));
  const normalizedQuery = query.trim();
  const params = new URLSearchParams({
    client_id: clientId,
    format: "json",
    limit: "50",
    include: "licenses musicinfo",
    audioformat: "mp31",
    audiodlformat: "mp31",
    imagesize: "200",
    groupby: "artist_id",
    durationbetween: "20_420",
  });

  if (normalizedQuery) params.set("search", normalizedQuery);
  if (fuzzyTags.length > 0) params.set("fuzzytags", fuzzyTags.join(" "));
  if (speeds.length > 0) params.set("speed", speeds.join(" "));
  if (vocalModes.length === 1) params.set("vocalinstrumental", vocalModes[0]);
  if (!normalizedQuery && fuzzyTags.length === 0) params.set("featured", "1");
  return params;
}

export function mapJamendoTracks(data: JamendoResponse): ExternalMusicResult[] {
  return (data.results || []).flatMap((track) => {
    if (!track.id || !track.name || !track.artist_name || !track.audio) return [];
    const tags = unique([
      ...(track.musicinfo?.tags?.genres || []),
      ...(track.musicinfo?.tags?.instruments || []),
      ...(track.musicinfo?.tags?.vartags || []),
    ]).slice(0, 8);

    return [{
      id: track.id,
      provider: "jamendo" as const,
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
    }];
  });
}

export function getJamendoChartTags(tagIds: string[]): string[] {
  const groupPriority: MusicSearchTag["group"][] = ["style", "mood", "timbre", "rhythm"];
  const selected = getMusicSearchTags(tagIds);
  return unique(
    groupPriority.flatMap((group) => selected.filter((tag) => tag.group === group).map((tag) => tag.chartTag))
  ).slice(0, 2);
}

async function readJamendoJson<T>(
  fetcher: typeof fetch,
  url: string,
  signal?: AbortSignal
): Promise<T | null> {
  try {
    const response = await fetcher(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal,
    });
    if (!response.ok) return null;
    const data = await response.json() as T & { headers?: JamendoResponse["headers"] };
    if (data.headers?.status && data.headers.status !== "success") return null;
    return data;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

export async function searchJamendoCatalog({
  clientId,
  tagIds,
  signal,
  fetcher = fetch,
}: {
  clientId: string;
  tagIds: string[];
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}): Promise<ExternalMusicResult[]> {
  const chartTags = getJamendoChartTags(tagIds);
  if (chartTags.length === 0) return [];

  const chartResults = await Promise.all(chartTags.map(async (chartTag) => {
    const params = new URLSearchParams({
      client_id: clientId,
      format: "json",
      limit: "10",
      tag: chartTag,
    });
    const data = await readJamendoJson<JamendoChartResponse>(
      fetcher,
      `${JAMENDO_CHART_TRACKS_URL}?${params.toString()}`,
      signal
    );
    return (data?.results || []).flatMap((track) => track.id ? [{ id: String(track.id), chartTag }] : []);
  }));

  const interleaved = Array.from(
    { length: Math.max(0, ...chartResults.map((results) => results.length)) },
    (_, index) => chartResults.flatMap((results) => results[index] ? [results[index]] : [])
  ).flat();
  const candidates = Array.from(
    new Map(interleaved.map((candidate) => [candidate.id, candidate])).values()
  ).slice(0, 14);

  const hydrated = await Promise.all(candidates.map(async ({ id, chartTag }) => {
    const params = new URLSearchParams({
      client_id: clientId,
      format: "json",
      limit: "1",
      track_id: id,
      audioformat: "mp31",
      audiodlformat: "mp31",
      imagesize: "200",
    });
    const data = await readJamendoJson<JamendoAlbumTracksResponse>(
      fetcher,
      `${JAMENDO_ALBUM_TRACKS_URL}?${params.toString()}`,
      signal
    );
    const album = data?.results?.[0];
    const track = album?.tracks?.find((item) => String(item.id) === id);
    if (!album || !track?.name || !track.audio || !album.artist_name) return null;

    return {
      id,
      provider: "jamendo" as const,
      title: track.name,
      artist: album.artist_name,
      album: album.name || undefined,
      durationSeconds: Number(track.duration || 0),
      tags: [chartTag],
      license: track.license_ccurl ? "Creative Commons" : "Jamendo",
      licenseUrl: track.license_ccurl || undefined,
      sourceUrl: `https://www.jamendo.com/track/${id}`,
      artworkUrl: album.image || undefined,
      previewUrl: track.audio,
      downloadable: Boolean(track.audiodownload_allowed && track.audiodownload),
    } satisfies ExternalMusicResult;
  }));

  return hydrated
    .flatMap((item): ExternalMusicResult[] => item?.downloadable ? [item] : [])
    .slice(0, 10);
}

export function toggleMusicSearchTagSelection(current: string[], tagId: string): string[] {
  const selectedTag = MUSIC_SEARCH_TAGS.find((tag) => tag.id === tagId);
  if (!selectedTag) return current;
  if (current.includes(tagId)) return current.filter((id) => id !== tagId);

  const otherGroups = current.filter((id) =>
    MUSIC_SEARCH_TAGS.find((tag) => tag.id === id)?.group !== selectedTag.group
  );
  return [...otherGroups, tagId];
}

export function isAllowedJamendoAudioUrl(value: string, expectedTrackId?: string): boolean {
  try {
    const url = new URL(value);
    const allowedHost = url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      /^prod-\d+\.storage\.jamendo\.com$/i.test(url.hostname);
    if (!allowedHost || !expectedTrackId) return allowedHost;
    const queryTrackId = url.searchParams.get("trackid");
    const pathTrackId = url.pathname.match(/\/track\/(\d+)(?:\/|$)/)?.[1];
    return queryTrackId === expectedTrackId || pathTrackId === expectedTrackId;
  } catch {
    return false;
  }
}
