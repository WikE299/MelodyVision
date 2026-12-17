import assert from "node:assert/strict";
import test from "node:test";
import {
  QUICK_ACCEPTANCE_HEADER,
  QUICK_ACCEPTANCE_HEADER_VALUE,
  isNonPersistentAcceptanceRequest,
  shouldUseRealAcceptanceService,
} from "../lib/acceptance-request.ts";

test("quick acceptance exposes only real media and model services", () => {
  for (const path of [
    "/api/music/search",
    "/api/music/download",
    "/api/analyze",
  "/api/experiment/audio-analysis",
    "/api/conversation/turn",
    "/api/conversation/respond",
    "/api/generate",
  ]) {
    assert.equal(shouldUseRealAcceptanceService(path), true, path);
  }

  for (const path of [
    "/api/experiment/event",
    "/api/experiment/trial",
    "/api/experiment/questionnaire",
    "/api/research/data",
  ]) {
    assert.equal(shouldUseRealAcceptanceService(path), false, path);
  }
});

test("only the dedicated quick acceptance header disables persistence", () => {
  const request = new Request("http://localhost/api/conversation/turn", {
    headers: { [QUICK_ACCEPTANCE_HEADER]: QUICK_ACCEPTANCE_HEADER_VALUE },
  });
  assert.equal(isNonPersistentAcceptanceRequest(request), true);
  assert.equal(
    isNonPersistentAcceptanceRequest(new Request("http://localhost/api/conversation/turn")),
    false
  );
});
