// Servidorzinho multiplayer da Lojinha da Tize
// Só nick + bonequinho andando. Sem conta, sem senha, sem recompensa,
// sem registro de gastos e sem guardar histórico: fechou a página, some.
const http = require("http");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 10000;

// Último estado conhecido de cada bonequinho online (só na memória).
const players = new Map(); // id -> { socket, state }

const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Lojinha da Tize multiplayer: no ar 💖\n");
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Não achei essa página.\n");
});

const wss = new WebSocketServer({ server });

function broadcast(exceptId, message) {
  const data = JSON.stringify(message);
  for (const [id, player] of players) {
    if (id !== exceptId && player.socket.readyState === 1) {
      player.socket.send(data);
    }
  }
}

wss.on("connection", (socket) => {
  let myId = null;

  socket.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return; // mensagem inválida: ignora
    }
    if (!msg || typeof msg.type !== "string") return;

    // Tipos que a lojinha usa: join, state, pet, leave
    if (msg.type === "join" && msg.id) {
      myId = String(msg.id);
      players.set(myId, { socket, state: msg });
      // Manda para quem acabou de entrar quem já está na lojinha
      for (const [id, player] of players) {
        if (id !== myId && player.state) socket.send(JSON.stringify(player.state));
      }
      broadcast(myId, msg);
      return;
    }

    if (!myId && msg.id) myId = String(msg.id);
    if (!myId) return;

    if (msg.type === "state") {
      const player = players.get(myId);
      if (player) player.state = msg;
      else players.set(myId, { socket, state: msg });
      broadcast(myId, msg);
    } else if (msg.type === "pet") {
      broadcast(myId, msg); // carinho no gatinho aparece para os outros
    } else if (msg.type === "leave") {
      players.delete(myId);
      broadcast(myId, msg);
    }
  });

  socket.on("close", () => {
    if (myId && players.has(myId)) {
      players.delete(myId);
      broadcast(myId, { type: "leave", id: myId });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Multiplayer da Lojinha ouvindo na porta ${PORT}`);
});
