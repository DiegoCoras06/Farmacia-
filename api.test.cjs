const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { randomUUID } = require("node:crypto");
test("Migración, accesos, movimientos, auditoría y respaldo", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs360-"));
  const port = 32000 + Math.floor(Math.random() * 15000);
  const api = require("node:child_process").spawn(
    process.execPath,
    ["server.cjs"],
    {
      env: {
        ...process.env,
        DATA_DIR: dir,
        DB: "db.json",
        PORT: String(port),
        HOST: "127.0.0.1",
        HTTPS: "",
      },
    },
  );
  t.after(() => api.kill());
  await Promise.race([
    require("node:events").once(api.stdout, "data"),
    require("node:events")
      .once(api, "exit")
      .then(() => {
        throw Error("No inició la API");
      }),
  ]);
  const req = (k, cookie = "", body, method = body ? "POST" : "GET") =>
    fetch("http://127.0.0.1:" + port + "/api/" + k, {
      headers: { cookie, "X-Farmastock": "1" },
      body: JSON.stringify(body),
      method,
    });
  const login = async (d) =>
    (await req("sesion", "", d)).headers.get("set-cookie").split(";")[0];
  assert.equal((await req("panel")).status, 401);
  const owner = { nombre: "Admin", clave: randomUUID(), inicial: true };
  const a = await login(owner);
  assert.equal((await req("sesion", "", owner)).status, 409);
  const panel = async () => (await req("panel", a)).json();
  const start = await panel();
  assert.equal(start.productos.length, require("./db.json").productos.length);
  const emp = { nombre: "Empleado", clave: randomUUID() };
  assert.equal((await req("usuarios", a, emp)).status, 200);
  const b = await login(emp);
  assert.equal((await req("productos", b, {})).status, 403);
  const p = start.productos.find((p) => p.activo);
  assert.equal(
    (await req("movimientos", b, { id: p.id, cantidad: -p.stockActual - 1 }))
      .status,
    400,
  );
  assert.equal(
    (await req("movimientos", b, { id: p.id, cantidad: 2 })).status,
    200,
  );
  assert.equal(
    (await panel()).productos.find((x) => x.id === p.id).stockActual,
    p.stockActual + 2,
  );
  await req("usuarios", a, emp, "PATCH");
  assert.equal((await req("panel", b)).status, 401);
  assert.ok((await panel()).auditoria.length >= 4);
  const { archivo } = await (await req("respaldo", a, {})).json();
  const copy = new (require("node:sqlite").DatabaseSync)(
    path.join(dir, archivo),
    { readOnly: true },
  );
  assert.equal(
    copy.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  copy.close();
});
