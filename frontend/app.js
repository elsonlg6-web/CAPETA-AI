const chat = document.getElementById("chat");
const form = document.getElementById("chat-form");
const messageInput = document.getElementById("message");
const sendButton = document.getElementById("send");
const micButton = document.getElementById("mic-button");
const voiceGender = document.getElementById("voice-gender");
const autoVoice = document.getElementById("auto-voice");

let sessionId = localStorage.getItem("capeta_session");

if (!sessionId) {
    sessionId = "capeta-" + crypto.randomUUID();
    localStorage.setItem("capeta_session", sessionId);
}

let audioAtual = null;

function adicionarMensagem(texto, tipo) {
    const mensagem = document.createElement("div");
    mensagem.className = `message ${tipo}`;
    mensagem.textContent = texto;
    chat.appendChild(mensagem);
    chat.scrollTop = chat.scrollHeight;
    return mensagem;
}

async function falar(texto, botao) {
    if (!texto || !autoVoice.checked) return;

    try {
        if (audioAtual) {
            audioAtual.pause();
            audioAtual = null;
        }

        if (botao) {
            botao.textContent = "A gerar áudio...";
            botao.disabled = true;
        }

        const resposta = await fetch("/api/voice", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                text: texto,
                gender: voiceGender.value
            })
        });

        if (!resposta.ok) throw new Error("Falha na geração de voz.");

        const dados = await resposta.json();
        const audioBlob = await fetch(
            `data:${dados.mime_type};base64,${dados.audio}`
        ).then(r => r.blob());

        const url = URL.createObjectURL(audioBlob);
        audioAtual = new Audio(url);

        audioAtual.onended = () => {
            URL.revokeObjectURL(url);
            audioAtual = null;
            if (botao) {
                botao.textContent = "🔊 Ouvir";
                botao.disabled = false;
            }
        };

        await audioAtual.play();

    } catch (erro) {
        console.error("Erro de áudio:", erro);
        if (botao) {
            botao.textContent = "Tentar áudio";
            botao.disabled = false;
        }
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const mensagem = messageInput.value.trim();
    if (!mensagem) return;

    const boasVindas = chat.querySelector(".welcome");
    if (boasVindas) boasVindas.remove();

    adicionarMensagem(mensagem, "user");
    messageInput.value = "";
    sendButton.disabled = true;

    const carregamento = adicionarMensagem(
        "CAPETA está a pensar...", "assistant"
    );

    try {
        const resposta = await fetch("/api/chat", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                message: mensagem,
                session_id: sessionId
            })
        });

        if (!resposta.ok) throw new Error("Erro de comunicação.");

        const dados = await resposta.json();
        const texto = dados.response || "Não recebi uma resposta.";
        carregamento.textContent = texto;

        const botaoAudio = document.createElement("button");
        botaoAudio.type = "button";
        botaoAudio.className = "audio-button";
        botaoAudio.textContent = "🔊 Ouvir";
        botaoAudio.addEventListener("click", () => falar(texto, botaoAudio));
        chat.appendChild(botaoAudio);

        if (autoVoice.checked) {
            falar(texto, botaoAudio);
        }

    } catch (erro) {
        carregamento.textContent =
            "Não foi possível ligar ao CAPETA. Tenta novamente.";
        console.error(erro);

    } finally {
        sendButton.disabled = false;
        messageInput.focus();
    }
});

// Reconhecimento de voz do navegador
const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

if (SpeechRecognition) {
    const reconhecimento = new SpeechRecognition();
    reconhecimento.lang = "pt-AO";
    reconhecimento.continuous = false;
    reconhecimento.interimResults = true;

    let aGravar = false;

    micButton.addEventListener("click", () => {
        if (aGravar) {
            reconhecimento.stop();
            return;
        }

        reconhecimento.lang = "pt-AO";
        aGravar = true;
        micButton.textContent = "⏹";
        reconhecimento.start();
    });

    reconhecimento.onresult = (event) => {
        let texto = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
            texto += event.results[i][0].transcript;
        }

        messageInput.value = texto;
    };

    reconhecimento.onend = () => {
        aGravar = false;
        micButton.textContent = "🎙";

        if (messageInput.value.trim()) {
            form.requestSubmit();
        }
    };

    reconhecimento.onerror = (event) => {
        console.error("Erro no microfone:", event.error);
        aGravar = false;
        micButton.textContent = "🎙";
    };

} else {
    micButton.disabled = true;
    micButton.title = "Este navegador não suporta reconhecimento de voz.";
}
