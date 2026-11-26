
import os
import sys
import sqlite3
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR / "backend"))

from intelligence import get_ai_response

DB_PATH = BASE_DIR / "storage" / "capeta_memory.db"
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(title="CAPETA AI", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

def inicializar_memoria():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT,
                role TEXT,
                content TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

inicializar_memoria()

class ChatRequest(BaseModel):
    message: str
    session_id: str = "default"

def guardar_mensagem(session_id, role, content):
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """INSERT INTO conversations
            (session_id, role, content)
            VALUES (?, ?, ?)""",
            (session_id, role, content)
        )

def obter_historico(session_id, limite=12):
    with sqlite3.connect(DB_PATH) as conn:
        linhas = conn.execute(
            """SELECT role, content FROM conversations
            WHERE session_id = ?
            ORDER BY id DESC LIMIT ?""",
            (session_id, limite)
        ).fetchall()

    return [
        {"role": role, "content": content}
        for role, content in reversed(linhas)
    ]

@app.get("/api/status")
def status():
    return {
        "name": "CAPETA",
        "status": "online",
        "ai": "Gemini",
        "model": "gemini-3.5-flash-lite",
        "memory": DB_PATH.exists()
    }

@app.post("/api/chat")
def chat(request: ChatRequest):
    mensagem = request.message.strip()

    if not mensagem:
        return {"response": "Escreve uma mensagem para conversarmos."}

    historico = obter_historico(request.session_id)

    guardar_mensagem(request.session_id, "user", mensagem)

    resposta = get_ai_response(mensagem, historico)

    guardar_mensagem(request.session_id, "assistant", resposta)

    return {"response": resposta}

@app.get("/")
def inicio():
    ficheiro = FRONTEND_DIR / "index.html"

    if ficheiro.exists():
        return FileResponse(ficheiro)

    return {"message": "CAPETA está online. Interface em construção."}

if FRONTEND_DIR.exists():
    app.mount(
        "/static",
        StaticFiles(directory=str(FRONTEND_DIR)),
        name="static"
    )
