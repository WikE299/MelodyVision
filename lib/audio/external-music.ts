export type ExternalMusicProvider = "jamendo";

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
