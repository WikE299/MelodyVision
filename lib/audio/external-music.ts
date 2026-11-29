export type ExternalMusicProvider = "jamendo";
export const JAMENDO_TRACKS_URL = "https://api.jamendo.com/v3.0/tracks/";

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
  speed?: "verylow" | "low" | "medium" | "high" | "veryhigh";
  vocalinstrumental?: "vocal" | "instrumental";
}

export const MUSIC_SEARCH_TAGS: MusicSearchTag[] = [
  { id: "calm", label: "宁静", group: "mood", jamendoTags: ["relaxing", "calm"] },
  { id: "intense", label: "激烈", group: "mood", jamendoTags: ["energetic", "epic"] },
  { id: "sad", label: "悲伤", group: "mood", jamendoTags: ["sad", "melancholic"] },
  { id: "happy", label: "欢快", group: "mood", jamendoTags: ["happy", "fun"] },
  { id: "mysterious", label: "神秘", group: "mood", jamendoTags: ["mysterious", "dark"] },
  { id: "classical", label: "古典", group: "style", jamendoTags: ["classical"] },
  { id: "jazz", label: "爵士", group: "style", jamendoTags: ["jazz"] },
  { id: "electronic", label: "电子", group: "style", jamendoTags: ["electronic"] },
  { id: "folk", label: "民谣", group: "style", jamendoTags: ["folk"] },
  { id: "ambient", label: "氛围", group: "style", jamendoTags: ["ambient"] },
  { id: "cinematic", label: "电影感", group: "style", jamendoTags: ["soundtrack", "cinematic"] },
  { id: "instrumental", label: "器乐", group: "timbre", vocalinstrumental: "instrumental" },
  { id: "vocal", label: "人声", group: "timbre", vocalinstrumental: "vocal" },
  { id: "piano", label: "钢琴", group: "timbre", jamendoTags: ["piano"] },
  { id: "strings", label: "弦乐", group: "timbre", jamendoTags: ["strings"] },
  { id: "orchestral", label: "管弦", group: "timbre", jamendoTags: ["orchestral"] },
  { id: "slow", label: "慢速", group: "rhythm", speed: "low" },
  { id: "medium", label: "中速", group: "rhythm", speed: "medium" },
  { id: "fast", label: "快速", group: "rhythm", speed: "high" },
  { id: "groove", label: "律动明显", group: "rhythm", jamendoTags: ["groove"] },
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
