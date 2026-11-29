import assert from "node:assert/strict";
import test from "node:test";
import {
  isAllowedJamendoAudioUrl,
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
