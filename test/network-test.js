const assert = require("node:assert");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const tls = require("node:tls");

const {
  normalizeNetwork,
  validateNetwork,
  chromiumProxyRules,
  redactProxy,
} = require("../src/main/network/config");
const {
  startBypassProxy,
  stopBypassProxy,
} = require("../src/main/network/bypass-proxy");
const { createProxyFetch } = require("../src/main/network/proxy-fetch");
const { getProxyAgents } = require("../src/main/network/proxy-agent");

const TLS_KEY = `-----BEGIN PRIVATE KEY-----
MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDOTnc60yuLBrZx
nD5m9kGzefVkjs3HlT8BJphP6amb1oHjZMlmJ2tjRqHsSXLoYRc0EdyNiOhJ+VaE
GOJGbp+0xShH4hllfERkpcRzx+8Dr6zvLqewVwOVVMe0WlItWFCucGa3rqHdFsXz
e7cBtm5XysY92CbLmrCgHGOhUQV0OlEy7/788TDRMpSf1oJK5Sm9R21qofAa/475
PsbdYpBnyJWWO1A1E03EwW6LpCmopyDJ6GtmT+QZ4TC2/Cxz1XXCpWjPGCp/RmPK
Mjc5pz3MiBki1SeC1nv1UlDrNVDb/vUGOk1OWEPPmfO4+EZ0o65wnTJMDMgMuDBW
PXsM7gL9AgMBAAECggEAUzYH1iStZ+ZduQY1jy7dQig7R4Nn0YvLfUnVXkoXPIFx
I0gYCYl1wXWQQu8/FyZuBvT7WeTyGEAm2qH0xkbBSNbKz++MocfVCClqSu7F4108
qb5OKYx3KAipgf96LMr1w94XOBgKNlQEpJfuMRUlfWiOvAwOXcn3WqUItFyrD/zq
M5/Xv+kTkBy9szCe9E2uiyEUe8jIjHuUcrtL6Ya99nxU5USDln81LqJ829a3mjls
A0XUbi0H5uW9vPDTSdXLUajrS1hoAGiNO3cOTCl3n/o/MctDJTF/Cj9TImzSAawR
RpG/6bk0LTT9MBOtblY2nTotYrpqglzOFwszmy2KqwKBgQDomhqUI5FO4/1jXSyH
SW6B1VQpqWSCGNIIUU/JHUq/KiQDET2IWWyogDU3TxetzmrEKMywx+BOOYkaN7wH
k6xgyCNi19MisXVzo4YwZ/4FrQLs5tsQ+LycMZ00Qr29CzFnXEtiSavoyOiemqgR
uxUZgdshMB4fywrM37qI2upOhwKBgQDjDzWGR01cX35mlvsFP3zbBgyOHDwQ2Bn7
pNd+qjREJbbJGLesuK+36E8mKgL1Aialf/RPc/gL8+GtRDPT58He7cUuole+JiAa
qWwMDmkTJwM2X64N4H8p9NqLXHoIe3JAZemlGFn1kzw0/SUDH+X/BOssIBz1GNHG
OpC7E4BfWwKBgDk6EOf5iDqcpS7ZMadnTaTr03Uck/neGW6qcrLMXiOCPrHyf+0X
8z/Rq0YcU3sTmfkBALtNscYNKcolhEFo97QoCWy8JNoYRwlYZh9qtni3BE08zxDx
4ZWcL004Tm5AXrtLXdCkx4LSS0kaS9dw69QGut8Dc6Xm0pVtRft9wL/pAoGBANdq
Nn2OZ/abInByDPSNpwakVoT8hH/2hbAYU9n34F5G6YMf0CItlYgE/hJXCTcpM0EQ
g9hdTZcJabHYYtNHrMazDb+QhW4A/bRNyBQoF8fz2zhazeacdgh4JF7S/XPOqjYu
edwHnlE9voEHKXYtbSbko7jZPp/JTDuklGrntYLBAoGBAI12brd+bPgLtIE4l3uB
ZVbIG7KMyL04UjaZkCkN3n0wn0loDHA+IVu2BZyef+thoJizjopmySN7ITpxjXzw
X40IMNDKw/DXeI5gFCU2ZKdnm4PNW4UJe17TBUs02bnAl84+61hpuriNDI2wCgPH
ThGFC2twUv4DBeYVOlfDhIhU
-----END PRIVATE KEY-----`;

const TLS_CERT = `-----BEGIN CERTIFICATE-----
MIIDGjCCAgKgAwIBAgIUHyZjvEfLfFzLoEm9072ujcQDHIEwDQYJKoZIhvcNAQEL
BQAwFDESMBAGA1UEAwwJMTI3LjAuMC4xMB4XDTI2MTIxNDIxMTAwOFoXDTM2MTIx
MTIxMTAwOFowFDESMBAGA1UEAwwJMTI3LjAuMC4xMIIBIjANBgkqhkiG9w0BAQEF
AAOCAQ8AMIIBCgKCAQEAzk53OtMriwa2cZw+ZvZBs3n1ZI7Nx5U/ASaYT+mpm9aB
42TJZidrY0ah7Ely6GEXNBHcjYjoSflWhBjiRm6ftMUoR+IZZXxEZKXEc8fvA6+s
7y6nsFcDlVTHtFpSLVhQrnBmt66h3RbF83u3AbZuV8rGPdgmy5qwoBxjoVEFdDpR
Mu/+/PEw0TKUn9aCSuUpvUdtaqHwGv+O+T7G3WKQZ8iVljtQNRNNxMFui6QpqKcg
yehrZk/kGeEwtvwsc9V1wqVozxgqf0ZjyjI3Oac9zIgZItUngtZ79VJQ6zVQ2/71
BjpNTlhDz5nzuPhGdKOucJ0yTAzIDLgwVj17DO4C/QIDAQABo2QwYjAdBgNVHQ4E
FgQUW2kCiUcIc+OI+yG6gx+JOkUlo/kwHwYDVR0jBBgwFoAUW2kCiUcIc+OI+yG6
gx+JOkUlo/kwDwYDVR0TAQH/BAUwAwEB/zAPBgNVHREECDAGhwR/AAABMA0GCSqG
SIb3DQEBCwUAA4IBAQAnPOcYMvspoPXA0uzJOCZyeORHGMnTtNoiGsqsgiBZa/U2
CvHRccElpysnbslz6FkkdWOFsRXE26xdWHzCyzFhtarx0tiPqXY0KaJxH5qCQhK/
4e8+/4bop2AWJsGuUauC9uzCCpwPJxMqcXwS58ntyF0KWzEGYmcGX9XpVQY7v3yP
qolOGrenWEaovWYVuDmGF6Z0vvIP4T8wh8KENlU5jfMFXAqb/Ro67UlaFpq6v5ki
6k4o/uCajjDrGxVkGSXHwNlMI3aW8rLS7lb/2XhpFksF1V2jAx/4jyaTtzy+AYWc
IaX3ni3OSJ5fM2ZmA5h6eJAxZXKVsuF31x94K5z2
-----END CERTIFICATE-----`;

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}

function onceData(socket) {
  return new Promise((resolve, reject) => {
    socket.once("data", resolve);
    socket.once("error", reject);
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

const defaults = normalizeNetwork();
assert.equal(defaults.mode, "builtin-bypass");
assert.equal(defaults.customProxyUrl, "");
assert.equal(defaults.proxyDownloads, false);
assert.match(defaults.dohProvider, /^https:\/\//);
assert.equal(normalizeNetwork({ mode: "direct" }).mode, "direct");

const custom = normalizeNetwork({
  mode: "custom-proxy",
  customProxyUrl: " socks5h://127.0.0.1:9050 ",
  proxyDownloads: true,
});
assert.equal(custom.mode, "custom-proxy");
assert.equal(custom.customProxyUrl, "socks5h://127.0.0.1:9050");
assert.equal(custom.proxyDownloads, true);
assert.equal(validateNetwork(custom), "");
assert.match(validateNetwork({ mode: "custom-proxy" }), /proxy/i);
assert.equal(
  normalizeNetwork({ mode: "custom-proxy", customProxyUrl: "127.0.0.1:9050" })
    .customProxyUrl,
  ""
);
assert.equal(normalizeNetwork({ mode: "unknown" }).mode, "builtin-bypass");
assert.equal(
  chromiumProxyRules("socks5h://127.0.0.1:9050"),
  "socks5://127.0.0.1:9050"
);
assert.equal(
  redactProxy("http://user:pass@127.0.0.1:40000"),
  "http://127.0.0.1:40000"
);

(async () => {
  const echo = net.createServer((socket) => {
    socket.on("data", (chunk) => socket.write(chunk));
  });
  const web = http.createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("proxy-ok");
  });
  const secure = https.createServer({ key: TLS_KEY, cert: TLS_CERT }, (request, response) => {
    response.writeHead(200, { "Content-Type": "text/plain" });
    response.end("tls-ok");
  });

  const echoPort = await listen(echo);
  const webPort = await listen(web);
  const securePort = await listen(secure);
  const proxy = await startBypassProxy({ dohProvider: "https://1.1.1.1/dns-query" });
  assert.ok(proxy.port > 0);
  assert.equal(proxy.url, "http://127.0.0.1:" + proxy.port);

  const client = net.connect({ host: "127.0.0.1", port: proxy.port });
  try {
    await new Promise((resolve, reject) => {
      client.once("connect", resolve);
      client.once("error", reject);
    });

    client.write(
      "CONNECT 127.0.0.1:" +
        echoPort +
        " HTTP/1.1\r\nHost: 127.0.0.1:" +
        echoPort +
        "\r\n\r\n"
    );

    let header = Buffer.alloc(0);
    while (header.indexOf("\r\n\r\n") < 0) {
      header = Buffer.concat([header, await onceData(client)]);
    }
    assert.match(header.toString("latin1"), /^HTTP\/1\.1 200/);

    const payload = Buffer.from([
      0x16, 0x03, 0x01, 0x00, 0x05, 0x41, 0x42, 0x43, 0x44, 0x45,
    ]);
    const echoed = new Promise((resolve) => {
      const chunks = [];
      const onData = (chunk) => {
        chunks.push(chunk);
        const all = Buffer.concat(chunks);
        if (all.length >= payload.length) {
          client.removeListener("data", onData);
          resolve(all);
        }
      };
      client.on("data", onData);
    });
    client.write(payload);
    assert.equal(Buffer.compare(await echoed, payload), 0);
  } finally {
    client.destroy();
  }

  const response = await new Promise((resolve, reject) => {
    const request = http.get(
      {
        host: "127.0.0.1",
        port: proxy.port,
        path: "http://127.0.0.1:" + webPort + "/",
        headers: { Host: "127.0.0.1:" + webPort },
      },
      (result) => {
        const chunks = [];
        result.on("data", (chunk) => chunks.push(chunk));
        result.on("end", () =>
          resolve({ status: result.statusCode, body: Buffer.concat(chunks).toString() })
        );
      }
    );
    request.on("error", reject);
  });
  assert.equal(response.status, 200);
  assert.equal(response.body, "proxy-ok");

  const fetched = await createProxyFetch(proxy.url)(
    "http://127.0.0.1:" + webPort + "/"
  );
  assert.equal(fetched.status, 200);
  assert.equal(await fetched.text(), "proxy-ok");

  const agents = getProxyAgents(proxy.url);
  const secureResponse = await new Promise((resolve, reject) => {
    const request = https.get(
      {
        host: "127.0.0.1",
        port: securePort,
        path: "/",
        agent: agents.https,
        rejectUnauthorized: false,
      },
      (result) => {
        const chunks = [];
        result.on("data", (chunk) => chunks.push(chunk));
        result.on("end", () =>
          resolve({ status: result.statusCode, body: Buffer.concat(chunks).toString() })
        );
      }
    );
    request.on("error", reject);
  });
  assert.equal(secureResponse.status, 200);
  assert.equal(secureResponse.body, "tls-ok");

  await stopBypassProxy();
  await closeServer(echo);
  await closeServer(web);
  await closeServer(secure);
  console.log("PASS network");
})().catch(async (error) => {
  await stopBypassProxy();
  console.error(error);
  process.exit(1);
});
