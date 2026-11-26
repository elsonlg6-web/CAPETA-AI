
import os
import time
from google import genai

MODEL = "gemini-3.5-flash-lite"

def get_ai_response(message, history=None):

    api_key = os.environ.get("GEMINI_API_KEY")

    if not api_key:
        return "A ligação ao Gemini não está configurada."

    prompt = """
Tu és CAPETA, um assistente de inteligência artificial.
O teu criador é Afonso Mendonça Filgueiro.

És inteligente, curioso, educado e descontraído.
Responde de forma clara, natural e objectiva.
Ensina passo a passo quando necessário.
Comunica em português de Angola e noutras línguas.
"""

    if history:
        for item in history:
            role = item.get("role", "user")
            content = item.get("content", "")
            prompt += f"\n{role}: {content}"

    prompt += f"\nUtilizador: {message}\nCAPETA:"

    client = genai.Client(api_key=api_key)

    for tentativa in range(3):
        try:
            print(f"Tentativa {tentativa + 1}")

            response = client.models.generate_content(
                model=MODEL,
                contents=prompt
            )

            return response.text or "Sem resposta do Gemini."

        except Exception as erro:
            print("Erro:", erro)

            if tentativa < 2:
                time.sleep(3 * (tentativa + 1))

    return "O Gemini está temporariamente indisponível."
