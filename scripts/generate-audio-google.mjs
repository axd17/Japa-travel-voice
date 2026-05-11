import https from "node:https";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const audiosDir = path.join(projectRoot, "audios");
const dataFile = path.join(projectRoot, "data.js");
const manifestFile = path.join(audiosDir, "manifest.json");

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

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadTtsMp3(text) {
  const query = new URLSearchParams({
    ie: "UTF-8",
    client: "tw-ob",
    tl: "ja",
    q: text
  }).toString();

  const url = `https://translate.google.com/translate_tts?${query}`;

  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"
        }
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const body = Buffer.concat(chunks);
          if (response.statusCode !== 200) {
            reject(new Error(`Google TTS ${response.statusCode}: ${body.toString("utf8")}`));
            return;
          }

          resolve(body);
        });
      }
    );

    request.on("error", reject);
  });
}

async function main() {
  await mkdir(audiosDir, { recursive: true });

  const data = loadPhraseData(await readFile(dataFile, "utf8"));
  const manifest = await loadExistingManifest();
  manifest.generatedAt = new Date().toISOString();
  manifest.provider = "Google Translate TTS";
  manifest.model = "translate_tts";
  manifest.voice = "ja";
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

    const audio = await downloadTtsMp3(input);
    await writeFile(outputFile, audio);
    manifest.files[phrase.id] = { normal: outputUrl, input };
    generated += 1;
    console.log(`Audio ${generated + skipped}/${phrases.length}: ${phrase.id}`);
    await delay(180);
  }

  await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Listo. Generados: ${generated}. Ya existian: ${skipped}. Manifest: ${path.relative(projectRoot, manifestFile)}`);
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
