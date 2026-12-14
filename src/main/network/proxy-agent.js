const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const tls = require("node:tls");

const { isValidProxyUrl } = require("./config");

const PROXY_TIMEOUT = 15000;
const AGENT_CACHE_LIMIT = 4;
const agentCache = new Map();

function parseProxy(value) {
  if (!isValidProxyUrl(value)) throw new Error("Invalid proxy URL");
  const parsed = new URL(String(value).trim());
  return {
    protocol: parsed.protocol,
    host: parsed.hostname,
    port: Number(parsed.port) || (parsed.protocol === "http:" ? 8080 : 1080),
    username: decodeURIComponent(parsed.username || ""),
    password: decodeURIComponent(parsed.password || ""),
  };
}

function hostPort(host, port) {
  return (net.isIP(host) === 6 ? "[" + host + "]" : host) + ":" + port;
}

function connectHttpProxy(proxy, host, port, callback) {
  const socket = net.connect({ host: proxy.host, port: proxy.port });
  let buffer = Buffer.alloc(0);
  let settled = false;

  const finish = (error) => {
    if (settled) return;
    settled = true;
    socket.setTimeout(0);
    socket.removeListener("data", onData);
    socket.removeListener("error", onError);
    socket.removeListener("timeout", onTimeout);
    if (error) {
      socket.destroy();
      callback(error);
      return;
    }
    callback(null, socket);
  };

  const onError = (error) => finish(error);
  const onTimeout = () => finish(new Error("Proxy connection timed out"));
  const onData = (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    const end = buffer.indexOf("\r\n\r\n");
    if (end < 0) {
      if (buffer.length > 16 * 1024) finish(new Error("Proxy response was too large"));
      return;
    }

    const headers = buffer.subarray(0, end).toString("latin1");
    const rest = buffer.subarray(end + 4);
    const status = headers.match(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/i);
    if (!status || Number(status[1]) !== 200) {
      const line = headers.split(/\r?\n/)[0] || "CONNECT failed";
      finish(new Error("Proxy CONNECT failed: " + line));
      return;
    }

    socket.pause();
    if (rest.length) socket.unshift(rest);
    finish(null);
    process.nextTick(() => socket.resume());
  };

  socket.setTimeout(PROXY_TIMEOUT);
  socket.on("timeout", onTimeout);
  socket.on("error", onError);
  socket.on("data", onData);
  socket.once("connect", () => {
    const authorization = proxy.username
      ? "Proxy-Authorization: Basic " +
        Buffer.from(proxy.username + ":" + proxy.password).toString("base64") +
        "\r\n"
      : "";
    socket.write(
      "CONNECT " +
        hostPort(host, port) +
        " HTTP/1.1\r\nHost: " +
        hostPort(host, port) +
        "\r\n" +
        authorization +
        "Proxy-Connection: keep-alive\r\n\r\n"
    );
  });
}

function connectSocks5(proxy, host, port, callback) {
  const socket = net.connect({ host: proxy.host, port: proxy.port });
  let state = "method";
  let buffer = Buffer.alloc(0);
  let settled = false;

  const finish = (error) => {
    if (settled) return;
    settled = true;
    socket.setTimeout(0);
    socket.removeListener("data", onData);
    socket.removeListener("error", onError);
    socket.removeListener("timeout", onTimeout);
    if (error) {
      socket.destroy();
      callback(error);
      return;
    }
    callback(null, socket);
  };

  const onError = (error) => finish(error);
  const onTimeout = () => finish(new Error("SOCKS5 proxy connection timed out"));

  const sendConnect = () => {
    const ip = net.isIP(host);
    const portBytes = Buffer.from([(port >> 8) & 0xff, port & 0xff]);
    let address;
    if (ip === 4) {
      address = Buffer.from([1, ...host.split(".").map(Number)]);
    } else {
      const name = Buffer.from(host);
      if (name.length > 255) {
        finish(new Error("SOCKS5 hostname is too long"));
        return;
      }
      address = Buffer.concat([Buffer.from([3, name.length]), name]);
    }
    socket.write(Buffer.concat([Buffer.from([5, 1, 0]), address, portBytes]));
  };

  const onData = (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);

    if (state === "method") {
      if (buffer.length < 2) return;
      const version = buffer[0];
      const method = buffer[1];
      buffer = buffer.subarray(2);
      if (version !== 5) {
        finish(new Error("SOCKS5 proxy returned an invalid version"));
        return;
      }
      if (method === 0x00) {
        state = "connect";
        sendConnect();
      } else if (method === 0x02 && proxy.username) {
        state = "auth";
        const username = Buffer.from(proxy.username);
        const password = Buffer.from(proxy.password);
        socket.write(
          Buffer.concat([
            Buffer.from([1, username.length]),
            username,
            Buffer.from([password.length]),
            password,
          ])
        );
      } else {
        finish(new Error("SOCKS5 proxy rejected the authentication methods"));
      }
      return;
    }

    if (state === "auth") {
      if (buffer.length < 2) return;
      const version = buffer[0];
      const status = buffer[1];
      buffer = buffer.subarray(2);
      if (version !== 1 || status !== 0) {
        finish(new Error("SOCKS5 proxy authentication failed"));
        return;
      }
      state = "connect";
      sendConnect();
      return;
    }

    if (state === "connect") {
      if (buffer.length < 4) return;
      const version = buffer[0];
      const reply = buffer[1];
      const type = buffer[3];
      if (version !== 5) {
        finish(new Error("SOCKS5 proxy returned an invalid version"));
        return;
      }

      let addressLength = 0;
      let offset = 4;
      if (type === 1) addressLength = 4;
      else if (type === 4) addressLength = 16;
      else if (type === 3) {
        if (buffer.length < 5) return;
        addressLength = buffer[4];
        offset = 5;
      } else {
        finish(new Error("SOCKS5 proxy returned an invalid address type"));
        return;
      }

      if (buffer.length < offset + addressLength + 2) return;
      if (reply !== 0) {
        finish(new Error("SOCKS5 proxy could not connect, code " + reply));
        return;
      }

      const rest = buffer.subarray(offset + addressLength + 2);
      buffer = Buffer.alloc(0);
      socket.pause();
      if (rest.length) socket.unshift(rest);
      finish(null);
      process.nextTick(() => socket.resume());
    }
  };

  socket.setTimeout(PROXY_TIMEOUT);
  socket.on("timeout", onTimeout);
  socket.on("error", onError);
  socket.on("data", onData);
  socket.once("connect", () => {
    const methods = proxy.username ? [0x00, 0x02] : [0x00];
    socket.write(Buffer.from([5, methods.length, ...methods]));
  });
}

function createAgents(proxyUrl) {
  const proxy = parseProxy(proxyUrl);
  const connect = proxy.protocol === "http:" ? connectHttpProxy : connectSocks5;

  const makeHttpAgent = () => {
    const agent = new http.Agent({ keepAlive: false, maxSockets: 8 });
    agent.createConnection = (options, callback) => {
      const host = options.host || options.hostname;
      const port = Number(options.port) || 80;
      connect(proxy, host, port, callback);
    };
    return agent;
  };

  const makeHttpsAgent = () => {
    const agent = new https.Agent({ keepAlive: false, maxSockets: 8 });
    agent.createConnection = (options, callback) => {
      const host = options.host || options.hostname;
      const port = Number(options.port) || 443;
      connect(proxy, host, port, (error, socket) => {
        if (error) {
          callback(error);
          return;
        }

        const tlsOptions = { socket };
        if (options.servername) tlsOptions.servername = options.servername;
        else if (!net.isIP(host)) tlsOptions.servername = host;
        for (const key of [
          "rejectUnauthorized",
          "ca",
          "cert",
          "key",
          "pfx",
          "passphrase",
          "checkServerIdentity",
          "minVersion",
          "maxVersion",
          "ciphers",
          "ALPNProtocols",
        ]) {
          if (options[key] !== undefined) tlsOptions[key] = options[key];
        }

        let settled = false;
        const tlsSocket = tls.connect(tlsOptions);
        const finish = (failure) => {
          if (settled) return;
          settled = true;
          tlsSocket.removeListener("secureConnect", onSecure);
          tlsSocket.removeListener("error", onError);
          if (failure) {
            tlsSocket.destroy();
            callback(failure);
            return;
          }
          callback(null, tlsSocket);
        };
        const onSecure = () => finish(null);
        const onError = (failure) => finish(failure);

        tlsSocket.once("secureConnect", onSecure);
        tlsSocket.once("error", onError);
      });
    };
    return agent;
  };

  return {
    http: makeHttpAgent(),
    https: makeHttpsAgent(),
  };
}

function getProxyAgents(proxyUrl) {
  if (!proxyUrl) return null;
  if (!isValidProxyUrl(proxyUrl)) throw new Error("Invalid proxy URL");
  const key = String(proxyUrl).trim();
  if (agentCache.has(key)) return agentCache.get(key);

  const agents = createAgents(key);
  agentCache.set(key, agents);
  while (agentCache.size > AGENT_CACHE_LIMIT) {
    const oldest = agentCache.keys().next().value;
    if (oldest === undefined) break;
    agentCache.delete(oldest);
  }
  return agents;
}

module.exports = { getProxyAgents };
