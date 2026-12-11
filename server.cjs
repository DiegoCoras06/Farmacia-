const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const {
  randomUUID,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} = require("node:crypto");
const dir = process.env.DATA_DIR || "data";
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(dir, "farmastock.sqlite"));
db.exec(
  "CREATE TABLE IF NOT EXISTS items(kind TEXT,id TEXT,data TEXT,PRIMARY KEY(kind,id)); CREATE TABLE IF NOT EXISTS users(nombre TEXT PRIMARY KEY COLLATE NOCASE,rol TEXT,salt TEXT,hash TEXT,activo INTEGER)",
);
const run = (q, ...a) => db.prepare(q).run(...a);
const all = (kind) =>
  db
    .prepare("SELECT data FROM items WHERE kind=? ORDER BY rowid")
    .all(kind)
    .map((r) => JSON.parse(r.data));
function put(kind, obj) {
  run(
    "INSERT INTO items VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data",
    kind,
    obj.id,
    JSON.stringify(obj),
  );
}
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    fn();
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
if (!all("init").length)
  transaction(() => {
    const seed = JSON.parse(fs.readFileSync(process.env.DB || "db.json"));
    for (const k of ["productos", "movimientos"])
      for (const obj of seed[k]) put(k, obj);
    for (const nombre of new Set([
      ...seed.productos.map((p) => p.categoria),
      "Otros",
    ]))
      put("categorias", { nombre, id: randomUUID() });
    put("init", { id: "1" });
  });
const day = () => new Date().toISOString().slice(0, 10);
function backup(manual = false) {
  const file = path.join(
    dir,
    manual ? "manual-" + randomUUID() + ".sqlite" : "auto-" + day() + ".sqlite",
  );
  if (!fs.existsSync(file)) run("VACUUM INTO ?", file);
  return path.basename(file);
}
backup();
setInterval(() => {
  try {
    backup();
  } catch (e) {
    console.error(e);
  }
}, 3600000).unref();
const sessions = new Map(),
  attempts = new Map();
const users = () => db.prepare("SELECT nombre,rol,activo FROM users").all();
const check = (ok, msg, status = 400) => {
  if (!ok) throw Object.assign(Error(msg), { status });
};
function account(d, rol) {
  const nombre = String(d.nombre || "").trim();
  check(
    /^[\p{L}\d._ -]{3,40}$/u.test(nombre),
    "Usa un nombre de 3 a 40 caracteres.",
  );
  check(
    typeof d.clave === "string" &&
      d.clave.length >= 12 &&
      d.clave.length <= 128,
    "Usa una contraseña de 12 a 128 caracteres.",
  );
  check(
    !db.prepare("SELECT nombre FROM users WHERE nombre=?").get(nombre),
    "Ese usuario ya existe.",
  );
  const salt = randomBytes(16).toString("hex");
  run(
    "INSERT INTO users VALUES(?,?,?,?,1)",
    nombre,
    rol,
    salt,
    scryptSync(d.clave, salt, 64).toString("hex"),
  );
  return { nombre, rol };
}
function products() {
  const totals = new Map();
  for (const m of all("movimientos"))
    totals.set(m.idProducto, (totals.get(m.idProducto) || 0) + m.cantidad);
  return all("productos").map((p) => ({
    ...p,
    stockActual: totals.get(p.id) || 0,
  }));
}
function validate(p) {
  if (p.foto)
    check(
      typeof p.foto === "string" &&
        p.foto.length < 86000 &&
        /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(p.foto),
      "Foto no válida",
    );
  check(
    /^[A-Z]{3}-\d{4}$/.test(p.sku) &&
      typeof p.nombre === "string" &&
      p.nombre.trim().length >= 4 &&
      p.nombre.length <= 80 &&
      /^\d{8,14}$/.test(p.codigoBarras) &&
      String(p.lote || "").trim() &&
      all("categorias").some((c) => c.nombre === p.categoria),
    "Revisa el producto, SKU, lote, categoría y código de barras.",
  );
  check(
    Number.isFinite(p.costoCompra) &&
      Number.isFinite(p.precioVenta) &&
      p.costoCompra > 0 &&
      p.precioVenta > p.costoCompra &&
      Number.isSafeInteger(p.stockMinimo) &&
      p.stockMinimo > 0,
    "Revisa los precios y el stock mínimo.",
  );
  if (p.esPerecedero)
    check(
      /^\d{4}-\d\d-\d\d$/.test(p.fechaVencimiento) &&
        Number.isFinite(Date.parse(p.fechaVencimiento)) &&
        new Date(p.fechaVencimiento)
          .toISOString()
          .startsWith(p.fechaVencimiento),
      "Vencimiento inválido.",
    );
  if (p.proveedor)
    check(
      all("proveedores").some((x) => x.nombre === p.proveedor),
      "Proveedor inválido.",
    );
  check(
    !all("productos").some(
      (x) =>
        x.id !== p.id &&
        (x.sku === p.sku || String(x.codigoBarras) === String(p.codigoBarras)),
    ),
    "SKU o código de barras duplicado.",
  );
}
const cookie = "fs360=";
http
  .createServer(async (req, res) => {
    const send = (code, data) => {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    try {
      const u = new URL(req.url, "http://localhost"),
        [, api, k, id] = u.pathname.split("/"),
        method = req.method;
      check(api === "api", "Ruta inválida", 404);
      if (method !== "GET")
        check(req.headers["x-farmastock"] === "1", "Solicitud no válida", 403);
      let size = 0,
        buf = [];
      for await (const c of req) {
        size += c.length;
        check(size <= 100000, "Solicitud demasiado grande");
        buf.push(c);
      }
      const d = size ? JSON.parse(Buffer.concat(buf).toString()) : {};
      const token = req.headers.cookie
        ?.split(/;\s*/)
        .find((x) => x.startsWith(cookie))
        ?.slice(cookie.length);
      const s = sessions.get(token),
        user = s && s.until > Date.now() ? s.user : null;
      const audit = (accion, detalle) =>
        put("auditoria", {
          id: randomUUID(),
          fecha: new Date().toISOString(),
          usuario: user?.nombre || detalle,
          accion,
          detalle,
        });
      if (k === "sesion" && method === "GET")
        return send(200, { user, inicial: !users().length });
      if (k === "sesion" && method === "DELETE") {
        sessions.delete(token);
        res.setHeader(
          "Set-Cookie",
          cookie + "; Path=/; Max-Age=0; HttpOnly; SameSite=Strict",
        );
        return send(200, {});
      }
      if (k === "sesion" && method === "POST") {
        let current;
        if (d.inicial) {
          check(!users().length, "Ya existe un administrador.", 409);
          transaction(() => {
            current = account(d, "Administrador");
            audit("Configuración inicial", current.nombre);
          });
        } else {
          const name = String(d.nombre || "").trim(),
            key = name.toLowerCase();
          const failures = (attempts.get(key) || []).filter(
            (t) => t > Date.now() - 300000,
          );
          check(
            failures.length < 6,
            "Espera cinco minutos antes de reintentar.",
            429,
          );
          const row = db
            .prepare("SELECT * FROM users WHERE nombre=? AND activo=1")
            .get(name);
          const hash = scryptSync(
            String(d.clave || ""),
            row?.salt || "unknown",
            64,
          );
          if (!row || !timingSafeEqual(hash, Buffer.from(row.hash, "hex"))) {
            attempts.set(key, [...failures, Date.now()]);
            return send(401, { error: "Usuario o contraseña incorrectos." });
          }
          attempts.delete(key);
          current = { nombre: row.nombre, rol: row.rol };
        }
        const t = randomBytes(32).toString("hex");
        sessions.delete(token);
        sessions.set(t, { user: current, until: Date.now() + 28800000 });
        res.setHeader(
          "Set-Cookie",
          cookie +
            t +
            "; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800" +
            (process.env.HTTPS ? " ; Secure" : ""),
        );
        return send(200, { user: current });
      }
      check(user, "Inicia sesión para continuar.", 401);
      const admin = user.rol === "Administrador";
      if (method === "GET") {
        if (k === "productos") {
          const q = u.searchParams;
          return send(
            200,
            products().filter((p) =>
              q.has("sku")
                ? p.sku === q.get("sku")
                : p.activo &&
                  (!q.get("categoria") || p.categoria === q.get("categoria")) &&
                  (q.get("soloCriticos") !== "true" ||
                    p.stockActual <= p.stockMinimo) &&
                  [p.nombre, p.sku, p.codigoBarras]
                    .join(" ")
                    .toLowerCase()
                    .includes((q.get("termino") || "").toLowerCase()),
            ),
          );
        }
        if (k === "panel")
          return send(200, {
            productos: products(),
            movimientos: all("movimientos"),
            categorias: all("categorias"),
            proveedores: all("proveedores"),
            usuarios: admin ? users() : [],
            auditoria: admin ? all("auditoria").reverse() : [],
          });
        if (k === "movimientos") return send(200, all(k));
        return send(404, {});
      }
      check(
        admin || k === "movimientos",
        "Acción reservada al administrador.",
        403,
      );
      let out = { ok: true };
      if (k === "respaldo" && method === "POST") {
        const archivo = backup(true);
        audit("Respaldo", archivo);
        return send(200, { archivo });
      }
      transaction(() => {
        if (k === "usuarios" && method === "POST") {
          out = account(d, d.rol === "Administrador" ? d.rol : "Empleado");
          audit("Alta de usuario", out.nombre);
        } else if (k === "usuarios" && method === "PATCH") {
          const target = users().find((x) => x.nombre === d.nombre);
          check(
            target && target.nombre !== user.nombre,
            "No puedes cambiar tu propio acceso.",
          );
          run(
            "UPDATE users SET activo=? WHERE nombre=?",
            +!target.activo,
            target.nombre,
          );
          for (const [t, v] of sessions)
            if (v.user.nombre === target.nombre) sessions.delete(t);
          audit(target.activo ? "Suspensión" : "Reactivación", target.nombre);
        } else if (
          ["categorias", "proveedores"].includes(k) &&
          method === "POST"
        ) {
          const nombre = String(d.nombre || "").trim();
          check(
            nombre.length >= 2 &&
              nombre.length <= 70 &&
              !all(k).some(
                (x) => x.nombre.toLowerCase() === nombre.toLowerCase(),
              ),
            "Nombre inválido o repetido.",
          );
          out = {
            id: randomUUID(),
            nombre,
            contacto: String(d.contacto || "").slice(0, 100),
          };
          put(k, out);
          audit("Alta de " + k, nombre);
        } else if (
          k === "productos" &&
          ["POST", "PATCH", "DELETE"].includes(method)
        ) {
          const old =
            method === "POST"
              ? null
              : all(k).find((p) => p.id === id && p.activo);
          check(
            (!id && method === "POST") || old,
            "Producto no disponible.",
            404,
          );
          if (method === "DELETE") {
            put(k, { ...old, activo: false });
            audit("Baja", old.nombre);
          } else {
            const p = {
              ...old,
              ...d,
              id: old?.id || randomUUID(),
              sku: old?.sku || d.sku,
              activo: true,
            };
            delete p.stockActual;
            validate(p);
            put(k, p);
            audit(
              old ? "Edición" : "Alta de producto",
              p.nombre + " · " + p.sku,
            );
            out = products().find((x) => x.id === p.id);
          }
        } else if (k === "movimientos" && method === "POST") {
          const p = products().find((p) => p.id === d.id && p.activo);
          check(
            p &&
              Number.isSafeInteger(d.cantidad) &&
              d.cantidad &&
              Number.isSafeInteger(p.stockActual + d.cantidad) &&
              p.stockActual + d.cantidad >= 0,
            "Cantidad inválida o stock insuficiente.",
          );
          out = {
            id: randomUUID(),
            idProducto: p.id,
            cantidad: d.cantidad,
            fecha: new Date().toISOString(),
            usuario: user.nombre,
          };
          put(k, out);
          audit("Movimiento", p.nombre + " · " + d.cantidad);
        } else check(false, "Ruta no disponible", 404);
      });
      send(200, out);
    } catch (e) {
      if (!e.status) console.error(e);
      send(e.status || 500, {
        error: e.status ? e.message : "No se pudo completar la operación.",
      });
    }
  })
  .listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
    () => console.log("API lista"),
  );
