import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { EdgeTTS } from "@travisvn/edge-tts";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const audiosDir = path.join(projectRoot, "audios");
const dataFile = path.join(projectRoot, "data.js");
const manifestFile = path.join(audiosDir, "manifest.json");

const voice = process.env.EDGE_TTS_VOICE || "ja-JP-NanamiNeural";
const rate = process.env.EDGE_TTS_RATE || "-4%";
const selectedIds = new Set(
  (process.env.PHRASE_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
);

function loadPhraseData(source) {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: "data.js" });
  return context.window.TRAVEL_JAPANESE_DATA;
}

async function exists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

async function loadExistingManifest() {
  try {
    return JSON.parse(await readFile(manifestFile, "utf8"));
  } catch {
    return { files: {} };
  }
}

function ttsInputFor(phrase) {
  return phrase.ttsJapanese || phrase.japanese.replaceAll("...", "東京");
}

async function main() {
  await mkdir(audiosDir, { recursive: true });

  const data = loadPhraseData(await readFile(dataFile, "utf8"));
  const manifest = await loadExistingManifest();
  manifest.generatedAt = new Date().toISOString();
  manifest.provider = "Microsoft Edge TTS";
  manifest.model = "edge-online-tts";
  manifest.voice = voice;
  manifest.files = manifest.files || {};

  const phrases = selectedIds.size
    ? data.phrases.filter((phrase) => selectedIds.has(phrase.id))
    : data.phrases;

  let generated = 0;
  let skipped = 0;

  for (const phrase of phrases) {
    const outputName = `${phrase.id}.mp3`;
    const outputFile = path.join(audiosDir, outputName);
    const outputUrl = `audios/${outputName}`;
    const input = ttsInputFor(phrase);

    if (await exists(outputFile)) {
      skipped += 1;
      manifest.files[phrase.id] = { normal: outputUrl, input };
      continue;
    }

    const tts = new EdgeTTS(input, voice, { rate, volume: "+0%", pitch: "+0Hz" });
    const result = await tts.synthesize();
    const audio = Buffer.from(await result.audio.arrayBuffer());
    await writeFile(outputFile, audio);
    manifest.files[phrase.id] = { normal: outputUrl, input };
    generated += 1;
    console.log(`Audio ${generated + skipped}/${phrases.length}: ${phrase.id}`);
  }

  await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Listo. Generados: ${generated}. Ya existian: ${skipped}. Manifest: ${path.relative(projectRoot, manifestFile)}`);
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
