// Testler için sahte Google/Apple (OpenID Connect) sağlayıcısı. Yalnızca 127.0.0.1'de çalışır; gerçek sağlayıcıya hiçbir istek gitmez.
// Uygulama OAUTH_TEST_BASE_URL=http://127.0.0.1:<port> ile açılınca uç noktaları buraya yönelir:
//   /<p>/auth   → (tarayıcı) sıradaki kimlikle kod üretir; Google'da GET yönlendirme, Apple'da otomatik gönderilen form (form_post)
//   /<p>/token  → kodu kimlik jetonuna (RS256 imzalı) çevirir; client_secret ve PKCE'yi denetler
//   /<p>/jwks   → açık anahtar
//   POST /_identity  {provider, sub, email, email_verified, name, cancel?}  → sıradaki girişte kullanılacak kimlik
import { createServer } from "node:http";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const b64url = (b) => Buffer.from(b).toString("base64url");

export async function startFakeOidc({ port = 0 } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "test-" + randomBytes(4).toString("hex");
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  const next = { google: null, apple: null };
  const codes = new Map();
  const seen = { tokenRequests: [] };
  let base = "";

  const signJwt = (claims, opts = {}) => {
    const h = b64url(JSON.stringify({ alg: "RS256", kid: opts.kid ?? kid, typ: "JWT" }));
    const p = b64url(JSON.stringify(claims));
    const s = sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey);
    return `${h}.${p}.${b64url(s)}`;
  };

  const body = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const [, p, what] = url.pathname.split("/");
    try {
      if (url.pathname === "/_identity" && req.method === "POST") {
        const j = JSON.parse(await body(req));
        next[j.provider] = j;
        res.writeHead(204).end();
        return;
      }
      if (!["google", "apple"].includes(p)) { res.writeHead(404).end(); return; }
      if (what === "jwks") { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys: [jwk] })); return; }
      if (what === "auth") {
        const q = url.searchParams;
        const id = next[p];
        const redirect = q.get("redirect_uri");
        const params = new URLSearchParams({ state: q.get("state") ?? "" });
        if (!id || id.cancel) params.set("error", p === "apple" ? "user_cancelled_authorize" : "access_denied");
        else {
          const code = randomBytes(16).toString("hex");
          codes.set(code, { p, id, nonce: q.get("nonce"), clientId: q.get("client_id"), redirect, challenge: q.get("code_challenge") });
          params.set("code", code);
          if (p === "apple" && id.firstName) params.set("user", JSON.stringify({ name: { firstName: id.firstName, lastName: id.lastName ?? "" }, email: id.email }));
        }
        if (q.get("response_mode") === "form_post") {
          const inputs = [...params].map(([k, v]) => `<input type="hidden" name="${k}" value="${v.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`).join("");
          res.writeHead(200, { "content-type": "text/html; charset=utf-8" })
            .end(`<!doctype html><title>Sahte Apple</title><form method="post" action="${redirect}">${inputs}</form><script>document.forms[0].submit()</script>`);
        } else {
          res.writeHead(302, { location: `${redirect}?${params}` }).end();
        }
        return;
      }
      if (what === "token" && req.method === "POST") {
        const f = new URLSearchParams(await body(req));
        seen.tokenRequests.push(Object.fromEntries(f));
        const c = codes.get(f.get("code"));
        codes.delete(f.get("code"));
        const fail = (m) => res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: m }));
        if (!c || c.p !== p) return fail("invalid_grant");
        if (f.get("redirect_uri") !== c.redirect || f.get("client_id") !== c.clientId) return fail("invalid_grant");
        if (!f.get("client_secret")) return fail("invalid_client");
        if (p === "google") {
          const v = f.get("code_verifier") ?? "";
          if (!c.challenge || b64url(createHash("sha256").update(v).digest()) !== c.challenge) return fail("invalid_grant");
        }
        const now = Math.floor(Date.now() / 1000);
        const claims = { iss: `${base}/${p}`, aud: c.clientId, sub: c.id.sub, iat: now, exp: now + 600, nonce: c.nonce };
        if (c.id.email) { claims.email = c.id.email; claims.email_verified = p === "apple" ? String(c.id.email_verified ?? true) : (c.id.email_verified ?? true); }
        if (c.id.name && p === "google") claims.name = c.id.name;
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ access_token: "x", token_type: "Bearer", id_token: signJwt(claims) }));
        return;
      }
      res.writeHead(404).end();
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
  return {
    url: base, signJwt, kid, seen,
    setIdentity: (provider, id) => { next[provider] = id; },
    close: () => new Promise((r) => server.close(r)),
  };
}

// Doğrudan çalıştırılırsa (e2e için ayrı süreç): node e2e/fake-oidc.mjs 9790
if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await startFakeOidc({ port: Number(process.argv[2] ?? 9790) });
  console.log("Sahte OIDC sağlayıcısı:", s.url);
}
