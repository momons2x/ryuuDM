const http = require("node:http");
const https = require("node:https");
const net = require("node:net");

const log = require("../log");
const { DEFAULT_DOH } = require("./config");

const DOH_TIMEOUT = 5000;
const CONNECT_TIMEOUT = 15000;
const DNS_CACHE_LIMIT = 200;
const DNS_MIN_TTL = 60;
const DNS_MAX_TTL = 3600;
const DNS_DEFAULT_TTL = 300;
const FALLBACK_DOH = "https://8.8.8.8/resolve";

let proxyServer = null;
let proxyInfo = null;
const dnsCache = new Map();
const dnsInflight = new Map();
const openSockets = new Set();

function isIPv4(value) {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(String(value || ""));
}

function normalizeProvider(value) {
  try {
    const parsed = new URL(String(value || ""));
    if (parsed.protocol !== "https:" || !parsed.hostname) throw new Error("invalid");
    return parsed.href;
  } catch {
    return DEFAULT_DOH;
  }
}

function pickAddress(record) {
  const address = record.ips[record.index % record.ips.length];
  record.index = (record.index + 1) % record.ips.length;
  return address;
}

function queryDoh(provider, hostname) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(provider);
    } catch {
      reject(new Error("Invalid DoH provider"));
      return;
    }

    target.searchParams.set("name", hostname);
    target.searchParams.set("type", "A");

    const request = https.get(
      target,
      {
        headers: { Accept: "application/dns-json" },
        timeout: DOH_TIMEOUT,
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error("DoH returned HTTP " + response.statusCode));
          return;
        }

        const chunks = [];
        let size = 0;
        response.on("data", (chunk) => {
          size += chunk.length;
          if (size > 64 * 1024) {
            request.destroy(new Error("DoH response was too large"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          let data;
          try {
            data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {
            reject(new Error("DoH returned an invalid response"));
            return;
          }

          const answers = Array.isArray(data && data.Answer) ? data.Answer : [];
          const addresses = answers
            .filter((answer) => Number(answer && answer.type) === 1)
            .map((answer) => String(answer.data || "").trim())
            .filter(isIPv4);
          if (!addresses.length) {
            reject(new Error("DoH returned no A records"));
            return;
          }

          const ttlValues = answers
            .map((answer) => Number(answer && answer.TTL))
            .filter((ttl) => Number.isFinite(ttl) && ttl > 0);
          const ttl = ttlValues.length ? Math.min(...ttlValues) : DNS_DEFAULT_TTL;
          resolve({ ips: [...new Set(addresses)], ttl });
        });
        response.on("error", reject);
      }
    );

    request.on("timeout", () => {
      request.destroy(new Error("DoH request timed out"));
    });
    request.on("error", reject);
  });
}

async function resolveHost(hostname) {
  const host = String(hostname || "").trim().toLowerCase();
  if (!host) throw new Error("Missing hostname");
  if (isIPv4(host) || net.isIP(host)) return host;

  const cached = dnsCache.get(host);
  if (cached && cached.expires > Date.now() && cached.ips.length) {
    return pickAddress(cached);
  }

  if (dnsInflight.has(host)) return dnsInflight.get(host);

  const lookup = (async () => {
    let result;
    try {
      result = await queryDoh(proxyInfo ? proxyInfo.dohProvider : DEFAULT_DOH, host);
    } catch (primaryError) {
      log.warn("DoH lookup failed for " + host, primaryError);
      try {
        result = await queryDoh(FALLBACK_DOH, host);
      } catch (fallbackError) {
        log.error("DoH fallback failed for " + host, fallbackError);
        throw fallbackError;
      }
    }

    const ttl = Math.min(DNS_MAX_TTL, Math.max(DNS_MIN_TTL, result.ttl));
    const record = {
      ips: result.ips,
      expires: Date.now() + ttl * 1000,
      index: 0,
    };
    dnsCache.set(host, record);
    while (dnsCache.size > DNS_CACHE_LIMIT) {
      const oldest = dnsCache.keys().next().value;
      if (oldest === undefined) break;
      dnsCache.delete(oldest);
    }
    return pickAddress(record);
  })();

  dnsInflight.set(host, lookup);
  try {
    return await lookup;
  } finally {
    dnsInflight.delete(host);
  }
}

function parseConnectTarget(value) {
  try {
    const parsed = new URL("http://" + String(value || ""));
    return {
      host: parsed.hostname,
      port: Number(parsed.port) || 443,
    };
  } catch {
    return null;
  }
}

function rejectTunnel(client, message) {
  log.warn("Bypass proxy tunnel error: " + message);
  if (client && !client.destroyed) {
    try {
      client.write("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n");
    } catch {}
    client.destroy();
  }
}

function trackSocket(socket) {
  openSockets.add(socket);
  socket.once("close", () => openSockets.delete(socket));
}

function closeTunnel(client, remote) {
  if (client && !client.destroyed) client.destroy();
  if (remote && !remote.destroyed) remote.destroy();
}

function handleConnect(req, client, head) {
  const target = parseConnectTarget(req.url);
  if (!target) {
    rejectTunnel(client, "invalid CONNECT target " + req.url);
    return;
  }

  trackSocket(client);
  client.setNoDelay(true);
  client.on("error", (error) => {
    log.warn("Bypass proxy client error for " + target.host, error);
  });

  resolveHost(target.host)
    .then((address) => {
      if (client.destroyed) return;

      const remote = net.connect({
        host: address,
        port: target.port,
        family: net.isIP(address) === 6 ? 6 : 4,
      });
      trackSocket(remote);
      remote.setNoDelay(true);

      let established = false;
      const timeout = setTimeout(() => {
        if (established) return;
        closeTunnel(client, remote);
        rejectTunnel(client, "connection timed out for " + target.host);
      }, CONNECT_TIMEOUT);

      remote.once("connect", () => {
        established = true;
        clearTimeout(timeout);
        if (client.destroyed) {
          remote.destroy();
          return;
        }

        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        client.pause();
        remote.pipe(client);

        let started = false;
        const startTunnel = (chunk) => {
          if (started) return;
          started = true;
          client.pause();

          const tlsHello = chunk.length > 3 && chunk[0] === 0x16;
          if (tlsHello) {
            remote.write(chunk.subarray(0, 3));
            setTimeout(() => {
              if (remote.destroyed || client.destroyed) return;
              remote.write(chunk.subarray(3));
              client.pipe(remote);
              client.resume();
            }, 5);
          } else {
            remote.write(chunk);
            client.pipe(remote);
            client.resume();
          }
        };

        if (head && head.length) {
          startTunnel(head);
        } else {
          client.once("data", startTunnel);
          client.resume();
        }

        client.once("close", () => closeTunnel(client, remote));
        remote.once("close", () => closeTunnel(client, remote));
      });

      remote.once("error", (error) => {
        clearTimeout(timeout);
        log.warn("Bypass proxy remote error for " + target.host, error);
        closeTunnel(client, remote);
      });
    })
    .catch((error) => {
      rejectTunnel(client, "DNS lookup failed for " + target.host + ": " + error.message);
    });
}

function handleRequest(req, res) {
  let target;
  try {
    target = new URL(req.url);
  } catch {
    res.writeHead(400).end();
    return;
  }

  if (target.protocol !== "http:") {
    res.writeHead(400).end();
    return;
  }

  const headers = { ...req.headers };
  delete headers["proxy-connection"];
  delete headers["proxy-authorization"];

  const upstream = http.request(
    {
      hostname: target.hostname,
      port: Number(target.port) || 80,
      path: target.pathname + target.search,
      method: req.method,
      headers,
      lookup: (hostname, options, callback) => {
        resolveHost(hostname)
          .then((address) => callback(null, address, net.isIP(address) === 6 ? 6 : 4))
          .catch((error) => callback(error));
      },
      timeout: CONNECT_TIMEOUT,
    },
    (response) => {
      res.writeHead(response.statusCode || 502, response.headers);
      response.pipe(res);
    }
  );

  upstream.on("timeout", () => {
    upstream.destroy(new Error("Proxy request timed out"));
  });
  upstream.on("error", (error) => {
    log.warn("Bypass proxy HTTP error for " + target.hostname, error);
    if (!res.headersSent) res.writeHead(502, { "Content-Length": "0" });
    res.end();
  });
  req.pipe(upstream);
}

async function startBypassProxy(options = {}) {
  const provider = normalizeProvider(options.dohProvider || DEFAULT_DOH);
  if (proxyServer) {
    if (proxyInfo && proxyInfo.dohProvider === provider) return proxyInfo;
    await stopBypassProxy();
  }

  const server = http.createServer(handleRequest);
  server.on("connect", handleConnect);
  server.on("connection", trackSocket);
  server.on("error", (error) => {
    log.error("Bypass proxy server error", error);
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(0, "127.0.0.1");
  });

  const port = server.address().port;
  proxyServer = server;
  proxyInfo = {
    port,
    url: "http://127.0.0.1:" + port,
    dohProvider: provider,
  };
  log.info("Built-in bypass proxy listening on 127.0.0.1:" + port);
  return proxyInfo;
}

async function stopBypassProxy() {
  const server = proxyServer;
  if (!server) return;

  proxyServer = null;
  proxyInfo = null;

  for (const socket of openSockets) {
    try {
      socket.destroy();
    } catch {}
  }
  openSockets.clear();
  dnsCache.clear();
  dnsInflight.clear();

  await new Promise((resolve) => {
    try {
      server.close(() => resolve());
    } catch {
      resolve();
    }
  });
  log.info("Built-in bypass proxy stopped");
}

module.exports = {
  startBypassProxy,
  stopBypassProxy,
  resolveHost,
};
