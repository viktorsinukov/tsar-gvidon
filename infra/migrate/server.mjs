// Миграции базы в Yandex Serverless Containers: контейнер закрыт (вызывать может только сервисный аккаунт
// выкладки с ролью serverless.containers.invoker), POST /migrate запускает `prisma migrate deploy`.
// Prisma сама держит advisory-lock в базе, поэтому два одновременных запуска не испортят схему.
import { createServer } from "node:http";
import { spawn } from "node:child_process";

let running = null;

function migrate() {
  if (running) return running;
  running = new Promise((resolve) => {
    const p = spawn("pnpm", ["--filter", "@gvidon/db", "migrate:deploy"], { env: process.env });
    let out = "";
    const keep = (b) => {
      out = (out + b.toString()).slice(-8000);
    };
    p.stdout.on("data", keep);
    p.stderr.on("data", keep);
    p.on("close", (code) => {
      running = null;
      // Строка подключения может попасть в вывод Prisma при ошибке — вырезаем пароль
      resolve({ ok: code === 0, code, log: out.replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+@/g, "$1***@") });
    });
  });
  return running;
}

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }
  if (req.method !== "POST" || req.url !== "/migrate") {
    res.writeHead(404).end();
    return;
  }
  const r = await migrate();
  res.writeHead(r.ok ? 200 : 500, { "content-type": "application/json" }).end(JSON.stringify(r));
}).listen(Number(process.env.PORT ?? 8080), "0.0.0.0");
