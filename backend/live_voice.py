
import os
import asyncio

from google import genai
from google.genai import types
from fastapi import WebSocket, WebSocketDisconnect

LIVE_MODEL = "gemini-3.8-live"

VOICES = {
    "male": "Puck",
    "female": "Kore"
}

def criar_cliente_live():
    api_key = os.environ.get("GEMINI_API_KEY")

    if not api_key:
        raise RuntimeError("Chave Gemini não configurada.")

    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1beta")
    )

def criar_configuracao_live(genero="male"):
    voz = VOICES.get(genero.lower(), VOICES["male"])

    return types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        system_instruction=(
            "Tu és CAPETA, um assistente de inteligência artificial. "
            "O teu criador é Afonso Mendonça Filgueiro. "
            "És inteligente, curioso, educado e descontraído. "
            "Fala naturalmente em português de Angola. "
            "Escuta o utilizador com atenção e permite uma conversa espontânea."
        ),
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(
                    voice_name=voz
                )
            )
        )
    )

async def gerir_conversa_live(websocket: WebSocket):
    await websocket.accept()

    try:
        genero = websocket.query_params.get("gender", "male")
        cliente = criar_cliente_live()
        config = criar_configuracao_live(genero)

        async with cliente.aio.live.connect(
            model=LIVE_MODEL,
            config=config
        ) as sessao:

            await websocket.send_text("READY")

            async def enviar_audio():
                while True:
                    dados = await websocket.receive_bytes()

                    if dados:
                        await sessao.send_realtime_input(
                            audio=types.Blob(
                                data=dados,
                                mime_type="audio/pcm;rate=16000"
                            )
                        )

            async def receber_audio():
                contador_blocos = 0

                async for resposta in sessao.receive():
                    conteudo = resposta.server_content

                    if not conteudo:
                        continue

                    if conteudo.interrupted:
                        await websocket.send_text("INTERRUPTED")

                    if conteudo.model_turn:
                        for parte in conteudo.model_turn.parts:
                            if parte.inline_data:
                                contador_blocos += 1

                                if contador_blocos <= 5 or contador_blocos % 50 == 0:
                                    print(
                                        "ÁUDIO GEMINI:",
                                        "bloco:", contador_blocos,
                                        "| formato:", parte.inline_data.mime_type,
                                        "| bytes:", len(parte.inline_data.data)
                                    )

                                await websocket.send_bytes(
                                    parte.inline_data.data
                                )

                    if conteudo.turn_complete:
                        await websocket.send_text("TURN_COMPLETE")

            tarefas = [
                asyncio.create_task(enviar_audio()),
                asyncio.create_task(receber_audio())
            ]

            concluidas, pendentes = await asyncio.wait(
                tarefas,
                return_when=asyncio.FIRST_COMPLETED
            )

            for tarefa in concluidas:
                if tarefa.exception():
                    raise tarefa.exception()

            for tarefa in pendentes:
                tarefa.cancel()

            await asyncio.gather(
                *pendentes,
                return_exceptions=True
            )

    except WebSocketDisconnect:
        print("Utilizador desligou a conversa Live.")

    except Exception as erro:
        print("Erro Gemini Live:", repr(erro))

        try:
            await websocket.send_text("ERROR: " + str(erro))
        except Exception:
            pass

    finally:
        try:
            await websocket.close()
        except Exception:
            pass
