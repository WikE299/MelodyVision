export function safeAudioFilename(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "jamendo-track";
}

export function getUpstreamAudioHeaders(request: Request): Headers {
  const headers = new Headers({ Accept: "audio/mpeg,audio/*" });
  const range = request.headers.get("range");
  if (range) headers.set("Range", range);
  return headers;
}

interface FetchAudioOptions {
  attempts?: number;
  fetchImpl?: typeof fetch;
  wait?: (milliseconds: number) => Promise<void>;
}

export async function fetchUpstreamAudio(
  url: string,
  headers: Headers,
  options: FetchAudioOptions = {}
): Promise<Response> {
  const attempts = Math.max(1, options.attempts || 3);
  const fetchImpl = options.fetchImpl || fetch;
  const wait = options.wait || ((milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds)));
  let lastError: unknown;
  let lastResponse: Response | null = null;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers,
        signal: AbortSignal.timeout(45_000),
      });
      if (response.ok && response.body) return response;
      lastResponse = response;
      if (response.status < 500 && response.status !== 408 && response.status !== 429) {
        return response;
      }
      await response.body?.cancel().catch(() => undefined);
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) await wait(attempt * 300);
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error("Audio download failed");
}

export function createAudioProxyResponse(upstream: Response, filename: string): Response {
  const responseHeaders = new Headers({
    "Content-Type": upstream.headers.get("content-type")?.startsWith("audio/")
      ? upstream.headers.get("content-type")!
      : "audio/mpeg",
    "Content-Disposition": `inline; filename="${safeAudioFilename(filename)}.mp3"`,
    "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
    Vary: "Range",
  });
  for (const name of ["content-length", "content-range", "etag", "last-modified"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
