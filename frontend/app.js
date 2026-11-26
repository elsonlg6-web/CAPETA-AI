
const chat = document.getElementById("chat");
const form = document.getElementById("chat-form");
const messageInput = document.getElementById("message");
const sendButton = document.getElementById("send");

let sessionId = localStorage.getItem("capeta_session");

if (!sessionId) {
    sessionId = "capeta-" + crypto.randomUUID();
    localStorage.setItem("capeta_session", sessionId);
}

function adicionarMensagem(texto, tipo) {
    const mensagem = document.createElement("div");
    mensagem.className = `message ${tipo}`;
    mensagem.textContent = texto;
    chat.appendChild(mensagem);
    chat.scrollTop = chat.scrollHeight;
    return mensagem;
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

    const carregamento = adicionarMensagem("CAPETA está a pensar...", "assistant");

    try {
        const resposta = await fetch("api/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: mensagem,
                session_id: sessionId
            })
        });

        if (!resposta.ok) {
            throw new Error("Erro na comunicação com o servidor.");
        }

        const dados = await resposta.json();
        carregamento.textContent = dados.response || "Não recebi uma resposta.";

    } catch (erro) {
        carregamento.textContent = "Não foi possível ligar ao CAPETA. Tenta novamente.";
        console.error(erro);

    } finally {
        sendButton.disabled = false;
        messageInput.focus();
    }
});
