import assert from "node:assert/strict";
import test from "node:test";
import {
  getJamendoChartTags,
  isAllowedJamendoAudioUrl,
  searchJamendoCatalog,
  toggleMusicSearchTagSelection,
} from "../lib/audio/external-music.ts";

test("Jamendo audio proxy accepts only official HTTPS storage URLs", () => {
  assert.equal(
    isAllowedJamendoAudioUrl("https://prod-1.storage.jamendo.com/?trackid=1210558&format=mp31"),
    true
  );
  assert.equal(
    isAllowedJamendoAudioUrl(
      "https://prod-1.storage.jamendo.com/?trackid=1210558&format=mp31",
      "1210558"
    ),
    true
  );
  assert.equal(
    isAllowedJamendoAudioUrl(
      "https://prod-1.storage.jamendo.com/?trackid=1210558&format=mp31",
      "different-track"
    ),
    false
  );
  assert.equal(isAllowedJamendoAudioUrl("http://prod-1.storage.jamendo.com/track.mp3"), false);
  assert.equal(isAllowedJamendoAudioUrl("https://prod-1.storage.jamendo.com.evil.example/track.mp3"), false);
  assert.equal(isAllowedJamendoAudioUrl("https://user@prod-1.storage.jamendo.com/track.mp3"), false);
  assert.equal(isAllowedJamendoAudioUrl("https://example.com/track.mp3"), false);
});

test("music search keeps at most one selected tag per group", () => {
  assert.deepEqual(toggleMusicSearchTagSelection([], "calm"), ["calm"]);
  assert.deepEqual(toggleMusicSearchTagSelection(["calm", "jazz"], "sad"), ["jazz", "sad"]);
  assert.deepEqual(toggleMusicSearchTagSelection(["sad", "jazz"], "piano"), ["sad", "jazz", "piano"]);
  assert.deepEqual(toggleMusicSearchTagSelection(["sad", "jazz"], "sad"), ["jazz"]);
});

test("Jamendo chart tags favor style while preserving a second cue", () => {
  assert.deepEqual(
    getJamendoChartTags(["calm", "classical", "instrumental", "slow"]),
    ["classical", "chillout"]
  );
  assert.deepEqual(getJamendoChartTags(["groove"]), ["funk"]);
});

test("Jamendo chart search hydrates downloadable tracks", async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.includes("charts/track")) {
      return Response.json({ headers: { status: "success" }, results: [{ id: 123 }] });
    }
    assert.equal(url.searchParams.get("track_id"), "123");
    return Response.json({
      headers: { status: "success" },
      results: [{
        id: "album-1",
        name: "Test Album",
        artist_name: "Test Artist",
        image: "https://usercontent.jamendo.com/test.jpg",
        tracks: [{
          id: "123",
          name: "Test Track",
          duration: "45",
          audio: "https://prod-1.storage.jamendo.com/?trackid=123&format=mp31",
          audiodownload: "https://prod-1.storage.jamendo.com/download/track/123/mp31/",
          audiodownload_allowed: true,
          license_ccurl: "https://creativecommons.org/licenses/by/4.0/",
        }],
      }],
    });
  };

  const [track] = await searchJamendoCatalog({
    clientId: "public-client",
    tagIds: ["calm"],
    fetcher,
  });
  assert.equal(track.title, "Test Track");
  assert.equal(track.artist, "Test Artist");
  assert.equal(track.downloadable, true);
  assert.deepEqual(track.tags, ["chillout"]);
});
