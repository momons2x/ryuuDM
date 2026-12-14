const http = require("node:http");
const https = require("node:https");

const { getProxyAgents } = require("./proxy-agent");

function normalizeHeaders(value) {
  if (!value) return {};
  if (typeof value.forEach === "function") {
    const headers = {};
    value.forEach((headerValue, headerName) => {
      headers[String(headerName).toLowerCase()] = String(headerValue);
    });
    return headers;
  }
  if (Array.isArray(value)) {
    return Object.fromEntries(
      value.map(([name, headerValue]) => [String(name).toLowerCase(), String(headerValue)])
    );
  }
  return Object.fromEntries(
    Object.entries(value).map(([name, headerValue]) => [
      String(name).toLowerCase(),
      String(headerValue),
    ])
  );
}

function createResponse(response, finalUrl) {
  let bufferPromise = null;
  const readBuffer = () => {
    if (!bufferPromise) {
      bufferPromise = new Promise((resolve, reject) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
      });
    }
    return bufferPromise;
  };

  return {
    ok: (response.statusCode || 0) >= 200 && (response.statusCode || 0) < 300,
    status: response.statusCode || 0,
    statusText: response.statusMessage || "",
    url: finalUrl.href,
    headers: {
      get(name) {
        const value = response.headers[String(name).toLowerCase()];
        if (Array.isArray(value)) return value.join(", ");
        return value === undefined ? null : String(value);
      },
    },
    body: response,
    text() {
      return readBuffer().then((buffer) => buffer.toString("utf8"));
    },
    json() {
      return readBuffer().then((buffer) => JSON.parse(buffer.toString("utf8")));
    },
    arrayBuffer() {
      return readBuffer().then((buffer) =>
        buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
      );
    },
  };
}

function createProxyFetch(proxyUrl) {
  const agents = getProxyAgents(proxyUrl);

  const fetchWithProxy = (input, init = {}, redirects = 0) => {
    const url = new URL(typeof input === "string" ? input : input && input.url ? input.url : input);
    const method = String(init.method || "GET").toUpperCase();
    const headers = normalizeHeaders(init.headers);
    if (!headers["accept-encoding"]) headers["accept-encoding"] = "identity";
    if (!headers.accept) headers.accept = "*/*";

    const body = init.body;
    if (
      body != null &&
      !body.pipe &&
      headers["content-length"] === undefined
    ) {
      const size = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(String(body));
      headers["content-length"] = String(size);
    }

    return new Promise((resolve, reject) => {
      if (init.signal && init.signal.aborted) {
        reject(new Error("Request aborted"));
        return;
      }

      const lib = url.protocol === "https:" ? https : http;
      const agent = url.protocol === "https:" ? agents.https : agents.http;
      const request = lib.request(
        url,
        {
          method,
          headers,
          agent,
        },
        (response) => {
          const status = response.statusCode || 0;
          const location = response.headers.location;
          if ([301, 302, 303, 307, 308].includes(status) && location) {
            response.resume();
            if (redirects >= 5) {
              reject(new Error("Too many redirects"));
              return;
            }
            const nextUrl = new URL(location, url).href;
            const keepBody = status === 307 || status === 308;
            resolve(
              fetchWithProxy(
                nextUrl,
                {
                  ...init,
                  method: keepBody ? method : "GET",
                  body: keepBody ? body : undefined,
                },
                redirects + 1
              )
            );
            return;
          }
          resolve(createResponse(response, url));
        }
      );

      const abort = () => request.destroy(new Error("Request aborted"));
      if (init.signal) init.signal.addEventListener("abort", abort, { once: true });
      request.on("close", () => {
        if (init.signal) init.signal.removeEventListener("abort", abort);
      });
      request.on("error", reject);

      if (body != null) {
        if (body.pipe) body.pipe(request);
        else {
          request.write(body);
          request.end();
        }
      } else {
        request.end();
      }
    });
  };

  return fetchWithProxy;
}

module.exports = { createProxyFetch };
