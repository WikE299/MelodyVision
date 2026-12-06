import assert from "node:assert/strict";
import test from "node:test";
import { audioCatalog, getClearedPresetAudio } from "../lib/audio/catalog.ts";

test("formal preset lookup excludes recordings marked for rights review", () => {
  const cleared = audioCatalog.filter((item) => item.publicUseStatus === "cleared");
  const pending = audioCatalog.filter((item) => item.publicUseStatus === "needs-review");

  assert.ok(cleared.length >= 2);
  assert.ok(pending.length > 0);
  for (const item of cleared) assert.equal(getClearedPresetAudio(item.id)?.id, item.id);
  for (const item of pending) assert.equal(getClearedPresetAudio(item.id), null);
});
