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


// CONVERSA EM TEMPO REAL - CAPETA LIVE

let liveSocket = null;
let liveStream = null;
let liveContext = null;
let liveProcessor = null;
let liveSource = null;
let liveActive = false;
let fontesAudio = new Set();
let proximoAudio = 0;
let contadorAudioLive = 0;

function limparAudio() {
    fontesAudio.forEach(fonte => {
        try { fonte.stop(); } catch(e) {}
    });
    fontesAudio.clear();
    proximoAudio = liveContext ? liveContext.currentTime : 0;
}

function reproduzirAudio(dados) {
    if (!liveContext) return;

    const pcm = new Int16Array(dados);
    const buffer = liveContext.createBuffer(
        1, pcm.length, 24000
    );

    const canal = buffer.getChannelData(0);

    for (let i = 0; i < pcm.length; i++) {
        canal[i] = pcm[i] / 32768;
    }

    const fonte = liveContext.createBufferSource();
    fonte.buffer = buffer;
    fonte.connect(liveContext.destination);

    fonte.onended = () => fontesAudio.delete(fonte);

    const inicio = Math.max(
        proximoAudio,
        liveContext.currentTime
    );

    fonte.start(inicio);
    proximoAudio = inicio + buffer.duration;
    fontesAudio.add(fonte);
}

function converterPCM(audio, frequencia) {
    const proporcao = frequencia / 16000;
    const tamanho = Math.floor(audio.length / proporcao);
    const resultado = new Int16Array(tamanho);

    for (let i = 0; i < tamanho; i++) {
        const posicao = i * proporcao;
        const a = Math.floor(posicao);
        const b = Math.min(a + 1, audio.length - 1);
        const fracao = posicao - a;
        const valor = audio[a] * (1 - fracao) + audio[b] * fracao;

        resultado[i] = Math.max(
            -32768,
            Math.min(32767, valor < 0 ? valor * 32768 : valor * 32767)
        );
    }

    return resultado;
}

async function pararLive() {
    liveActive = false;

    if (liveProcessor) liveProcessor.disconnect();
    if (liveSource) liveSource.disconnect();

    if (liveStream) {
        liveStream.getTracks().forEach(t => t.stop());
    }

    if (liveSocket && liveSocket.readyState < 2) {
        liveSocket.close();
    }

    limparAudio();

    if (liveContext && liveContext.state !== "closed") {
        await liveContext.close();
    }

    liveSocket = null;
    liveStream = null;
    liveContext = null;
    liveProcessor = null;
    liveSource = null;

    micButton.textContent = "🎙";
    micButton.disabled = false;
}

async function iniciarLive() {
    if (liveActive) {
        await pararLive();
        return;
    }

    try {
        micButton.disabled = true;
        micButton.textContent = "A ligar...";

        liveContext = new (
            window.AudioContext || window.webkitAudioContext
        )();

        await liveContext.resume();

        liveStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                channelCount: 1,
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            }
        });

        const protocolo = location.protocol === "https:" ? "wss:" : "ws:";
        const endereco = `${protocolo}//${location.host}/ws/live?gender=${encodeURIComponent(voiceGender.value)}`;

        liveSocket = new WebSocket(endereco);
        liveSocket.binaryType = "arraybuffer";

        liveSocket.onmessage = async (evento) => {
            if (typeof evento.data === "string") {
                if (evento.data === "READY") {
                    liveActive = true;
                    micButton.disabled = false;
                    micButton.textContent = "⏹";

                    liveSource = liveContext.createMediaStreamSource(liveStream);
                    liveProcessor = liveContext.createScriptProcessor(4096, 1, 1);

                    const silencioso = liveContext.createGain();
                    silencioso.gain.value = 0;

                    liveProcessor.onaudioprocess = (e) => {
                        if (!liveActive || liveSocket.readyState !== WebSocket.OPEN) return;

                        const entrada = e.inputBuffer.getChannelData(0);
                        const pcm = converterPCM(entrada, liveContext.sampleRate);

                        if (pcm.length > 0) {
                            contadorAudioLive++;

                            if (contadorAudioLive === 1 || contadorAudioLive % 50 === 0) {
                                console.log(
                                    "CAPETA: blocos de áudio enviados:",
                                    contadorAudioLive,
                                    "| amostras:",
                                    pcm.length,
                                    "| frequência:",
                                    liveContext.sampleRate
                                );
                            }

                            liveSocket.send(pcm.buffer);
                        }
                    };

                    liveSource.connect(liveProcessor);
                    liveProcessor.connect(silencioso);
                    silencioso.connect(liveContext.destination);

                    adicionarMensagem("CAPETA está a ouvir. Podes falar.", "assistant");
                }

                if (evento.data === "INTERRUPTED") {
                    limparAudio();
                }

                if (evento.data.startsWith("ERROR:")) {
                    adicionarMensagem(evento.data, "assistant");
                    await pararLive();
                }
            } else {
                reproduzirAudio(evento.data);
            }
        };

        liveSocket.onclose = async () => {
            if (liveActive) await pararLive();
        };

        liveSocket.onerror = () => {
            adicionarMensagem("Falha na ligação de voz.", "assistant");
            pararLive();
        };

    } catch (erro) {
        console.error("Erro CAPETA Live:", erro);
        adicionarMensagem("Não foi possível iniciar o microfone: " + erro.message, "assistant");
        await pararLive();
    }
}

micButton.addEventListener("click", iniciarLive);
