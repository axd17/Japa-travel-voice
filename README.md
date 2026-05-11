# Japones de Viaje

PWA movil de frases orales para viajar por Japon siendo hispanohablante.

## Usar audios MP3 locales

La app reproduce primero MP3 locales desde `audios/manifest.json`. Si no existen, intenta usar una voz japonesa instalada en el navegador.

Para generar MP3 con el generador HTTP incluido:

```powershell
npm run generate:audios
```

Eso guarda los MP3 en `audios/` y actualiza `audios/manifest.json`.

Para generar MP3 con OpenAI TTS:

```powershell
$env:OPENAI_API_KEY="tu_api_key"
npm run generate:audios:openai
```

Opciones:

```powershell
$env:OPENAI_TTS_VOICE="marin"
$env:OPENAI_TTS_MODEL="gpt-4o-mini-tts"
$env:PHRASE_IDS="basics-001,basics-002"
npm run generate:audios
```

Las voces generadas por IA deben mostrarse como voces generadas por IA, no humanas. La app lo indica en el estado cuando encuentra audios locales.
