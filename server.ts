import { createServer } from "node:http";
import { Server } from "socket.io";
import { attachGameServer } from "./src/server/io";
import type { ClientToServer, ServerToClient } from "./src/game/types";

const prod = process.argv.includes("--prod");
if (prod) (process.env as Record<string, string>).NODE_ENV = "production";

const port = Number(process.env.PORT) || 3000;

async function main() {
  // Imported after NODE_ENV is set so Next picks the right mode.
  const { default: next } = await import("next");
  const app = next({ dev: !prod });
  const handle = app.getRequestHandler();
  await app.prepare();

  const httpServer = createServer((req, res) => handle(req, res));
  const io = new Server<ClientToServer, ServerToClient>(httpServer, {
    // Same origin as the Next app, so no CORS config is needed.
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });
  attachGameServer(io);

  httpServer.listen(port, () => {
    console.log(`Housie running at http://localhost:${port} (${prod ? "production" : "dev"})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
