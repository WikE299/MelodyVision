export const QUICK_ACCEPTANCE_HEADER = "x-melodyvision-quick-acceptance";
export const QUICK_ACCEPTANCE_HEADER_VALUE = "real-services-no-persistence";

const REAL_SERVICE_PATHS = new Set([
  "/api/analyze",
  "/api/experiment/audio-analysis",
  "/api/analyze/remote",
  "/api/audio/upload-ticket",
  "/api/comment",
  "/api/generate",
  "/api/music/download",
  "/api/music/search",
  "/api/readiness",
]);

export function shouldUseRealAcceptanceService(pathname: string): boolean {
  return REAL_SERVICE_PATHS.has(pathname) || pathname.startsWith("/api/conversation/");
}

export function isNonPersistentAcceptanceRequest(request: Request): boolean {
  return request.headers.get(QUICK_ACCEPTANCE_HEADER) === QUICK_ACCEPTANCE_HEADER_VALUE;
}
