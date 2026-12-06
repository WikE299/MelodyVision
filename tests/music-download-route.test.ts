import assert from "node:assert/strict";
import test from "node:test";

import { getExternalMusicPlaybackUrl } from "../lib/audio/external-music.ts";
import {
  createAudioProxyResponse,
  fetchUpstreamAudio,
  getUpstreamAudioHeaders,
} from "../lib/audio/jamendo-audio-proxy.ts";

test("external music playback uses a stable same-origin URL", () => {
  assert.equal(
    getExternalMusicPlaybackUrl("track id/1"),
    "/api/music/download?id=track%20id%2F1"
  );
  assert.equal(
    getExternalMusicPlaybackUrl(
      "1210558",
      "https://prod-1.storage.jamendo.com/?trackid=1210558&format=mp31"
    ),
    "/api/music/download?id=1210558&source=https%3A%2F%2Fprod-1.storage.jamendo.com%2F%3Ftrackid%3D1210558%26format%3Dmp31"
  );
});

test("music download streams audio and forwards range requests", async () => {
  const request = new Request("http://localhost/audio", { headers: { Range: "bytes=0-3" } });
  assert.equal(getUpstreamAudioHeaders(request).get("range"), "bytes=0-3");

  const upstream = new Response(new Uint8Array([1, 2, 3, 4]), {
    status: 206,
    headers: {
      "content-type": "audio/mpeg",
      "content-length": "4",
      "content-range": "bytes 0-3/2533888",
      "accept-ranges": "bytes",
    },
  });
  const response = createAudioProxyResponse(upstream, "Test track");
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 0-3/2533888");
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(response.headers.get("vary"), "Range");
  assert.match(response.headers.get("cache-control") || "", /s-maxage=86400/);
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3, 4]);
});

test("music download retries a transient upstream failure", async () => {
  let calls = 0;
  const response = await fetchUpstreamAudio(
    "https://example.test/audio.mp3",
    new Headers({ Accept: "audio/mpeg" }),
    {
      fetchImpl: (async () => {
        calls += 1;
        if (calls === 1) throw new TypeError("temporary TLS failure");
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        });
      }) as typeof fetch,
      wait: async () => undefined,
    }
  );

  assert.equal(calls, 2);
  assert.equal(response.status, 200);
});
