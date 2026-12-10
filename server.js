// Zero-dependency shared-state server for the eCoE Awards game.
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, "data.json");
const HOST_PIN_ENV = process.env.HOST_PIN;

let db = { version: 1, hostPin: "2026", enablers: null, awards: null, ballots: {} };
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DATA, "utf8"))); } catch (e) {}
if (HOST_PIN_ENV) db.hostPin = HOST_PIN_ENV;

function save() { db.version++; fs.writeFile(DATA, JSON.stringify(db), () => {}); }
function publicState() {
  return { version: db.version, enablers: db.enablers, awards: db.awards, ballots: db.ballots };
}
function send(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((ok, bad) => {
    let s = "";
    req.on("data", c => { s += c; if (s.length > 2e6) { req.destroy(); bad(); } });
    req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch (e) { bad(e); } });
  });
}

http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];
  try {
    if (req.method === "GET" && url === "/api/state") return send(res, 200, publicState());
    if (req.method === "POST" && url === "/api/verify") {
      const b = await body(req);
      return send(res, 200, { ok: String(b.pin) === db.hostPin });
    }
    if (req.method === "POST" && url === "/api/ballot") {
      const b = await body(req);
      const enablers = db.enablers;
      if (typeof b.voter !== "string" || !b.ballot || typeof b.ballot !== "object") return send(res, 400, { error: "bad" });
      if (enablers && enablers.indexOf(b.voter) === -1) return send(res, 400, { error: "unknown voter" });
      const clean = {};
      for (const k of Object.keys(b.ballot)) if (typeof b.ballot[k] === "string") clean[k] = b.ballot[k];
      db.ballots[b.voter] = clean; save();
      return send(res, 200, publicState());
    }
    if (req.method === "POST" && url === "/api/admin") {
      const b = await body(req);
      if (String(b.pin) !== db.hostPin) return send(res, 403, { error: "bad pin" });
      const p = b.patch || {};
      if (Array.isArray(p.enablers)) db.enablers = p.enablers;
      if (Array.isArray(p.awards)) db.awards = p.awards;
      if (p.ballots && typeof p.ballots === "object") db.ballots = p.ballots;
      if (typeof p.hostPin === "string" && p.hostPin.trim()) db.hostPin = p.hostPin.trim();
      save();
      return send(res, 200, publicState());
    }
    if (req.method === "GET" && (url === "/" || url === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(fs.readFileSync(path.join(__dirname, "public", "index.html")));
    }
    send(res, 404, { error: "not found" });
  } catch (e) { send(res, 400, { error: "bad request" }); }
}).listen(PORT, () => console.log("Awards server on http://localhost:" + PORT));
