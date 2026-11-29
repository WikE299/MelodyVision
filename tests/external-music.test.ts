import assert from "node:assert/strict";
import test from "node:test";
import {
  buildJamendoSearchParams,
  isAllowedJamendoAudioUrl,
  mapJamendoTracks,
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

test("Jamendo browser fallback reuses server filters and mapping", () => {
  const params = buildJamendoSearchParams({
    clientId: "public-client",
    tagIds: ["calm", "classical", "instrumental", "slow"],
  });
  assert.equal(params.get("client_id"), "public-client");
  assert.match(params.get("fuzzytags") || "", /calm/);
  assert.match(params.get("fuzzytags") || "", /classical/);
  assert.equal(params.get("vocalinstrumental"), "instrumental");
  assert.equal(params.get("speed"), "low");

  const [track] = mapJamendoTracks({
    results: [{
      id: "123",
      name: "Test Track",
      artist_name: "Test Artist",
      duration: 45,
      audio: "https://prod-1.storage.jamendo.com/?trackid=123&format=mp31",
      audiodownload: "https://prod-1.storage.jamendo.com/download/track/123/mp31/",
      audiodownload_allowed: true,
      musicinfo: { tags: { genres: ["classical"], instruments: ["piano"] } },
    }],
  });
  assert.equal(track.title, "Test Track");
  assert.equal(track.downloadable, true);
  assert.deepEqual(track.tags, ["classical", "piano"]);
});
