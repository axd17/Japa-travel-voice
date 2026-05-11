import https from "node:https";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, "..");
const audioDir = path.join(projectRoot, "audios");
const dataFile = path.join(projectRoot, "data.js");
const manifestFile = path.join(audioDir, "manifest.json");

const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";
const voice = process.env.OPENAI_TTS_VOICE || "marin";
const selectedIds = new Set(
  (process.env.PHRASE_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
);

if (!apiKey) {
  console.error("Falta OPENAI_API_KEY. Ejemplo PowerShell:");
  console.error("$env:OPENAI_API_KEY='tu_api_key'");
  process.exit(1);
}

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

function requestSpeech(input) {
  const payload = JSON.stringify({
    model,
    voice,
    input,
    response_format: "mp3",
    instructions: "Pronounce only this Japanese phrase in clear, natural standard Japanese for a Spanish-speaking traveler. Do not add translation or explanation."
  });

  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname: "api.openai.com",
        path: "/v1/audio/speech",
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload)
        }
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const body = Buffer.concat(chunks);
          if (response.statusCode >= 200 && response.statusCode < 300) {
            resolve(body);
            return;
          }

          reject(new Error(`OpenAI TTS ${response.statusCode}: ${body.toString("utf8")}`));
        });
      }
    );

    request.on("error", reject);
    request.write(payload);
    request.end();
  });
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

await mkdir(audioDir, { recursive: true });

const data = loadPhraseData(await readFile(dataFile, "utf8"));
const manifest = await loadExistingManifest();
manifest.generatedAt = new Date().toISOString();
manifest.provider = "OpenAI TTS";
manifest.model = model;
manifest.voice = voice;
manifest.files = manifest.files || {};

const phrases = selectedIds.size
  ? data.phrases.filter((phrase) => selectedIds.has(phrase.id))
  : data.phrases;

let generated = 0;
let skipped = 0;

for (const phrase of phrases) {
  const outputName = `${phrase.id}.mp3`;
  const outputFile = path.join(audioDir, outputName);
  const outputUrl = `audios/${outputName}`;

  if (await exists(outputFile)) {
    skipped += 1;
    manifest.files[phrase.id] = {
      normal: outputUrl,
      input: ttsInputFor(phrase)
    };
    continue;
  }

  const audio = await requestSpeech(ttsInputFor(phrase));
  await writeFile(outputFile, audio);
  manifest.files[phrase.id] = {
    normal: outputUrl,
    input: ttsInputFor(phrase)
  };
  generated += 1;
  console.log(`Audio ${generated + skipped}/${phrases.length}: ${phrase.id}`);
}

await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(`Listo. Generados: ${generated}. Ya existian: ${skipped}. Manifest: ${path.relative(projectRoot, manifestFile)}`);
