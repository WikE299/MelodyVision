const NODE_EXTENSIONS = /\.(?:[cm]?[jt]sx?|css|json)$/i;

const startsWithAny = (file, prefixes) => prefixes.some((prefix) => file.startsWith(prefix));

export function classifyReleaseFiles(inputFiles) {
  const files = Array.from(new Set(inputFiles.map((file) => file.trim()).filter(Boolean))).sort();
  const python = files.some((file) =>
    startsWithAny(file, ["services/audio-analysis/", "api/"]) && (/\.py$/i.test(file) || file.endsWith("requirements.txt"))
  ) || files.some((file) => file === "requirements.txt");
  const migrations = files.some((file) => file.startsWith("supabase/migrations/"));
  const dataSemantics = files.some((file) => startsWithAny(file, [
    "lib/db/",
    "lib/experiment-",
    "app/api/experiment/",
    "app/api/feedback/",
  ]));
  const agentSemantics = files.some((file) =>
    /(?:prompt-director|conversation|visual-scribe|musician-agent|questionnaire)/i.test(file)
  );
  const audioRuntime = files.some((file) => startsWithAny(file, [
    "api/audio-profile.py",
    "services/audio-analysis/",
    "app/api/analyze/",
    "app/api/audio/",
    "app/api/audio/upload-ticket/",
    "app/api/experiment/audio-analysis/",
    "lib/audio/",
    "lib/storage/audio-analysis",
  ])) || files.some((file) => file === "requirements.txt");

  const runtime = files.some((file) =>
    startsWithAny(file, ["app/", "components/", "lib/", "public/", "api/"]) ||
    [
      "package.json",
      "package-lock.json",
      "next.config.ts",
      "next.config.js",
      "tsconfig.json",
      "postcss.config.mjs",
      "vercel.json",
    ].includes(file)
  );
  const node = runtime || files.some((file) =>
    startsWithAny(file, ["tests/", "scripts/"]) && NODE_EXTENSIONS.test(file)
  );
  const vercel = runtime;
  const full = python || migrations || dataSemantics || agentSemantics;
  const mode = full ? "full" : runtime ? "standard" : "fast";

  return {
    mode,
    files,
    node,
    python,
    migrations,
    vercel,
    audioSmoke: audioRuntime,
    dataSemantics,
    agentSemantics,
  };
}

export function shouldBuildVercel(files) {
  return classifyReleaseFiles(files).vercel;
}
