import base64
from google import genai
from google.genai import types
import os

MODEL_TTS = "gemini-2.5-flash-preview-tts"

VOICES = {
    "male": "Puck",
    "female": "Kore"
}

def generate_speech(text, gender="male"):
    api_key = os.environ.get("GEMINI_API_KEY")

    if not api_key:
        raise RuntimeError("Chave Gemini não configurada.")

    voice_name = VOICES.get(gender.lower(), VOICES["male"])
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1beta")
    )

    response = client.models.generate_content(
        model=MODEL_TTS,
        contents=text,
        config=types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(
                        voice_name=voice_name
                    )
                )
            )
        )
    )

    audio_part = response.candidates[0].content.parts[0]

    if not audio_part.inline_data:
        raise RuntimeError("O Gemini não devolveu áudio.")

    audio_bytes = audio_part.inline_data.data

    return {
        "audio": base64.b64encode(audio_bytes).decode("utf-8"),
        "mime_type": audio_part.inline_data.mime_type,
        "voice": voice_name
    }
