const data = window.TRAVEL_JAPANESE_DATA;
const storageKeys = {
  category: "jpTravel:lastCategory",
  favorites: "jpTravel:favorites",
  essentials: "jpTravel:essentialsOnly"
};

const state = {
  category: localStorage.getItem(storageKeys.category) || "all",
  query: "",
  essentialsOnly: localStorage.getItem(storageKeys.essentials) !== "false",
  favoritesOnly: false,
  favorites: new Set(JSON.parse(localStorage.getItem(storageKeys.favorites) || "[]")),
  audioManifest: { files: {} },
  japaneseVoice: null,
  currentAudio: null,
  currentAudioUrl: null,
  deferredInstallPrompt: null
};

const els = {
  tabs: document.querySelector("#categoryTabs"),
  list: document.querySelector("#phraseList"),
  resultCount: document.querySelector("#resultCount"),
  voiceStatus: document.querySelector("#voiceStatus"),
  search: document.querySelector("#searchInput"),
  essentials: document.querySelector("#essentialsToggle"),
  favorites: document.querySelector("#favoritesToggle"),
  toast: document.querySelector("#toast"),
  install: document.querySelector("#installButton")
};

function normalizeText(value) {
  return value
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function categoryLabel(categoryId) {
  return data.categories.find((category) => category.id === categoryId)?.label || categoryId;
}

function getSavedFavorites() {
  return [...state.favorites];
}

function saveFavorites() {
  localStorage.setItem(storageKeys.favorites, JSON.stringify(getSavedFavorites()));
}

function setCategory(categoryId) {
  state.category = categoryId;
  localStorage.setItem(storageKeys.category, categoryId);
  render();
}

function toggleFavorite(phraseId) {
  if (state.favorites.has(phraseId)) {
    state.favorites.delete(phraseId);
    showToast("Quitado de favoritos");
  } else {
    state.favorites.add(phraseId);
    showToast("Guardado en favoritos");
  }

  saveFavorites();
  render();
}

function filteredPhrases() {
  const query = normalizeText(state.query);

  return data.phrases.filter((phrase) => {
    const matchesCategory = state.category === "all" || phrase.category === state.category;
    const matchesEssentials = !state.essentialsOnly || phrase.priority <= 2;
    const matchesFavorites = !state.favoritesOnly || state.favorites.has(phrase.id);
    const haystack = normalizeText(
      [
        phrase.spanish,
        phrase.romaji,
        phrase.tags.join(" "),
        categoryLabel(phrase.category)
      ].join(" ")
    );
    const matchesQuery = !query || haystack.includes(query);

    return matchesCategory && matchesEssentials && matchesFavorites && matchesQuery;
  });
}

function renderTabs() {
  els.tabs.replaceChildren(
    ...data.categories.map((category) => {
      const count = category.id === "all"
        ? data.phrases.length
        : data.phrases.filter((phrase) => phrase.category === category.id).length;
      const button = document.createElement("button");
      button.className = `category-tab${state.category === category.id ? " is-active" : ""}`;
      button.type = "button";
      button.setAttribute("aria-pressed", String(state.category === category.id));
      button.innerHTML = `
        <span class="tab-icon" aria-hidden="true">${category.icon}</span>
        <span>${category.label}</span>
        <small>${count}</small>
      `;
      button.addEventListener("click", () => setCategory(category.id));
      return button;
    })
  );
}

function renderFilters() {
  els.essentials.classList.toggle("is-active", state.essentialsOnly);
  els.essentials.setAttribute("aria-pressed", String(state.essentialsOnly));
  els.favorites.classList.toggle("is-active", state.favoritesOnly);
  els.favorites.setAttribute("aria-pressed", String(state.favoritesOnly));
}

function renderList() {
  const phrases = filteredPhrases();
  els.resultCount.textContent = `${phrases.length} ${phrases.length === 1 ? "frase" : "frases"}`;

  if (!phrases.length) {
    const empty = document.createElement("article");
    empty.className = "empty-state";
    empty.innerHTML = `
      <h2>No hay frases aqui</h2>
      <p>Cambia el filtro, busca otra palabra o desactiva favoritos.</p>
    `;
    els.list.replaceChildren(empty);
    return;
  }

  els.list.replaceChildren(
    ...phrases.map((phrase) => {
      const isFavorite = state.favorites.has(phrase.id);
      const card = document.createElement("article");
      card.className = "phrase-card";
      card.innerHTML = `
        <div class="phrase-copy">
          <div class="phrase-meta">
            <span>${categoryLabel(phrase.category)}</span>
            ${phrase.priority === 1 ? "<span>Esencial</span>" : ""}
          </div>
          <h2>${phrase.spanish}</h2>
          <p>${phrase.romaji}</p>
        </div>
        <div class="phrase-actions">
          <button class="icon-button favorite-button${isFavorite ? " is-active" : ""}" type="button" aria-label="${isFavorite ? "Quitar de favoritos" : "Guardar favorito"}" title="${isFavorite ? "Quitar de favoritos" : "Guardar favorito"}">
            ${isFavorite ? "★" : "☆"}
          </button>
          <button class="listen-button" type="button" data-speed="normal" aria-label="Escuchar en japones a velocidad normal">
            <span aria-hidden="true">▶</span>
            Normal
          </button>
          <button class="listen-button slow" type="button" data-speed="slow" aria-label="Escuchar en japones lento">
            <span aria-hidden="true">◔</span>
            Lento
          </button>
        </div>
      `;

      card.querySelector(".favorite-button").addEventListener("click", () => toggleFavorite(phrase.id));
      card.querySelectorAll(".listen-button").forEach((button) => {
        button.addEventListener("click", () => speakPhrase(phrase, button.dataset.speed));
      });

      return card;
    })
  );
}

function render() {
  renderTabs();
  renderFilters();
  renderList();
}

function findJapaneseVoice() {
  const localAudioCount = Object.keys(state.audioManifest.files || {}).length;
  if (localAudioCount) {
    els.voiceStatus.textContent = `Audios IA locales: ${localAudioCount}/${data.phrases.length}`;
    return;
  }

  if (!("speechSynthesis" in window)) {
    state.japaneseVoice = null;
    els.voiceStatus.textContent = "Sin audios locales ni sintesis compatible";
    return;
  }

  const voices = window.speechSynthesis.getVoices();
  state.japaneseVoice = voices.find((voice) => voice.lang?.toLowerCase().startsWith("ja"));

  if (state.japaneseVoice) {
    els.voiceStatus.textContent = `Voz japonesa: ${state.japaneseVoice.name}`;
  } else if (voices.length) {
    els.voiceStatus.textContent = "Sin audios locales ni voz japonesa";
  } else {
    els.voiceStatus.textContent = "Cargando voces del dispositivo...";
  }
}

function audioSourceFor(phrase, speed) {
  const entry = state.audioManifest.files?.[phrase.id];
  if (!entry) {
    return null;
  }

  if (typeof entry === "string") {
    return { src: entry, playbackRate: speed === "slow" ? 0.72 : 1 };
  }

  if (speed === "slow" && entry.slow) {
    return { src: entry.slow, playbackRate: 1 };
  }

  if (entry.normal) {
    return { src: entry.normal, playbackRate: speed === "slow" ? 0.72 : 1 };
  }

  return null;
}

async function playLocalAudio(phrase, speed) {
  const source = audioSourceFor(phrase, speed);
  if (!source) {
    return false;
  }

  try {
    if (state.currentAudio) {
      state.currentAudio.pause();
      state.currentAudio.currentTime = 0;
    }

    if (state.currentAudioUrl) {
      URL.revokeObjectURL(state.currentAudioUrl);
      state.currentAudioUrl = null;
    }

    window.speechSynthesis?.cancel();
    const response = await fetch(source.src, { cache: "force-cache" });
    if (!response.ok) {
      return false;
    }

    const blob = await response.blob();
    const normalizedBlob = blob.type.startsWith("audio/")
      ? blob
      : new Blob([await blob.arrayBuffer()], { type: "audio/mpeg" });
    const objectUrl = URL.createObjectURL(normalizedBlob);
    const audio = new Audio(objectUrl);
    audio.playbackRate = source.playbackRate;
    audio.addEventListener("ended", () => {
      if (state.currentAudioUrl === objectUrl) {
        URL.revokeObjectURL(objectUrl);
        state.currentAudioUrl = null;
      }
    }, { once: true });
    state.currentAudio = audio;
    state.currentAudioUrl = objectUrl;
    await audio.play();
    return true;
  } catch (error) {
    console.warn("Local audio failed", error);
    return false;
  }
}

function textForSpeech(phrase) {
  return phrase.ttsJapanese || phrase.japanese;
}

async function speakPhrase(phrase, speed) {
  if (await playLocalAudio(phrase, speed)) {
    return;
  }

  if (!("speechSynthesis" in window)) {
    showToast("Falta el MP3 local para esta frase.");
    return;
  }

  findJapaneseVoice();
  if (!state.japaneseVoice) {
    showToast("Falta el MP3 local y no hay voz japonesa instalada.");
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(textForSpeech(phrase));
  utterance.lang = "ja-JP";
  utterance.rate = speed === "slow" ? 0.68 : 0.92;
  utterance.pitch = 1;
  utterance.volume = 1;

  if (state.japaneseVoice) {
    utterance.voice = state.japaneseVoice;
  }

  utterance.onerror = () => {
    showToast("No se ha podido reproducir la frase.");
  };

  window.speechSynthesis.speak(utterance);
}

async function loadAudioManifest() {
  try {
    const response = await fetch("audios/manifest.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Audio manifest ${response.status}`);
    }

    const manifest = await response.json();
    state.audioManifest = {
      ...manifest,
      files: manifest.files || {}
    };
    findJapaneseVoice();
    cacheLocalAudio();
  } catch (error) {
    state.audioManifest = { files: {} };
    findJapaneseVoice();
  }
}

async function cacheLocalAudio() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  const urls = Object.values(state.audioManifest.files || {})
    .flatMap((entry) => {
      if (typeof entry === "string") {
        return [entry];
      }

      return [entry.normal, entry.slow].filter(Boolean);
    });

  if (!urls.length) {
    return;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({ type: "CACHE_AUDIO", urls });
  } catch (error) {
    console.warn("Audio cache warmup failed", error);
  }
}

let toastTimer;
function showToast(message) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 2600);
}

function wireEvents() {
  els.search.addEventListener("input", (event) => {
    state.query = event.target.value;
    renderList();
  });

  els.essentials.addEventListener("click", () => {
    state.essentialsOnly = !state.essentialsOnly;
    localStorage.setItem(storageKeys.essentials, String(state.essentialsOnly));
    render();
  });

  els.favorites.addEventListener("click", () => {
    state.favoritesOnly = !state.favoritesOnly;
    render();
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    els.install.hidden = false;
  });

  els.install.addEventListener("click", async () => {
    if (!state.deferredInstallPrompt) {
      return;
    }

    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    els.install.hidden = true;
  });

  if ("speechSynthesis" in window) {
    window.speechSynthesis.addEventListener("voiceschanged", findJapaneseVoice);
  }
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  try {
    await navigator.serviceWorker.register("sw.js");
  } catch (error) {
    console.warn("Service worker registration failed", error);
  }
}

wireEvents();
render();
findJapaneseVoice();
loadAudioManifest();
registerServiceWorker();
