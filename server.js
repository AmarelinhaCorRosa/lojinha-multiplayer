// Servidorzinho multiplayer da Lojinha da Tize
// Só nick + bonequinho andando. Sem conta, sem senha, sem recompensa,
// sem registro de gastos e sem guardar histórico: fechou a página, some.
//
// Contador de visitas (pedido da Beatriz em 2026-12-21): conta só o
// NÚMERO de visitas por dia, sem nome, sem IP, sem dado de ninguém.
// O total só aparece para quem tiver a chavinha secreta (VISITAS_CHAVE),
// ou seja, só a Beatriz e a Muse veem. Visitante não vê contador nenhum.
// Atenção: no plano grátis do Render o servidor dorme e reinicia, e a
// contagem guardada na memória zera nesses reinícios. A Muse confere todo
// dia e anota o número, então o histórico fica com ela.
const http = require("http");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 10000;
const VISITAS_CHAVE = process.env.VISITAS_CHAVE || "";

// Último estado conhecido de cada bonequinho online (só na memória).
const players = new Map(); // id -> { socket, state }

// Contagem de visitas por dia (só números, na memória).
const visitasPorDia = new Map(); // "2026-12-21" -> total
let visitasTotal = 0;
const servidorLigouEm = new Date().toISOString();

function diaDeHoje() {
  // Dia no fuso de São Paulo, para a contagem virar junto com o dia dela.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/health" || url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Lojinha da Tize multiplayer: no ar 💖\n");
    return;
  }

  // A página da lojinha chama isto uma vez por visita. Não devolve número
  // nenhum para o visitante, só um "ok" invisível.
  if (url.pathname === "/visita") {
    const hoje = diaDeHoje();
    visitasPorDia.set(hoje, (visitasPorDia.get(hoje) || 0) + 1);
    visitasTotal += 1;
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    });
    res.end("ok\n");
    return;
  }

  // Total de visitas: só com a chavinha secreta. Sem ela, finge que a
  // página nem existe.
  if (url.pathname === "/visitas") {
    if (!VISITAS_CHAVE || url.searchParams.get("chave") !== VISITAS_CHAVE) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Não achei essa página.\n");
      return;
    }
    const porDia = {};
    for (const [dia, total] of [...visitasPorDia.entries()].sort()) {
      porDia[dia] = total;
    }
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(
      JSON.stringify(
        { total: visitasTotal, porDia, servidorLigouEm },
        null,
        2
      ) + "\n"
    );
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
