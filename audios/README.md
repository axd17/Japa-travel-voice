# Audios locales

La app busca primero archivos MP3 locales declarados en `audios/manifest.json`.
Si no encuentra un MP3 para una frase, intenta usar la voz japonesa del navegador como respaldo.

Formato esperado del manifest:

```json
{
  "generatedAt": "2026-05-06T12:00:00.000Z",
  "provider": "Microsoft Edge TTS",
  "model": "edge-online-tts",
  "voice": "ja-JP-NanamiNeural",
  "files": {
    "basics-001": {
      "normal": "audios/basics-001.mp3"
    }
  }
}
```

El boton `Lento` reutiliza el MP3 normal con velocidad reducida, salvo que el manifest incluya un archivo `slow`.
