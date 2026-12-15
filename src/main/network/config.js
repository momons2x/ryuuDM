const DEFAULT_DOH = "https://1.1.1.1/dns-query";
const DEFAULT_NETWORK = Object.freeze({
  mode: "builtin-bypass",
  customProxyUrl: "",
  dohProvider: DEFAULT_DOH,
  proxyDownloads: false,
});
const NETWORK_MODES = new Set(["direct", "builtin-bypass", "custom-proxy"]);
const PROXY_PROTOCOLS = new Set(["http:", "socks5:", "socks5h:"]);

function isValidProxyUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return PROXY_PROTOCOLS.has(parsed.protocol) && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function isValidDohUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function normalizeNetwork(value) {
  const source = value && typeof value === "object" ? value : {};
  const mode = NETWORK_MODES.has(source.mode) ? source.mode : DEFAULT_NETWORK.mode;
  const proxyValue = String(source.customProxyUrl || "").trim();
  const dohValue = String(source.dohProvider || "").trim();

  return {
    mode,
    customProxyUrl: isValidProxyUrl(proxyValue) ? proxyValue : "",
    dohProvider: isValidDohUrl(dohValue) ? dohValue : DEFAULT_DOH,
    proxyDownloads: Boolean(source.proxyDownloads),
  };
}

function validateNetwork(network) {
  const value = normalizeNetwork(network);
  if (value.mode === "custom-proxy" && !value.customProxyUrl) {
    return "Enter an http:// or socks5h:// proxy address.";
  }
  return "";
}

function chromiumProxyRules(value) {
  const text = String(value || "").trim();
  return text.replace(/^socks5h:\/\//i, "socks5://");
}

function redactProxy(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    parsed.username = "";
    parsed.password = "";
    return parsed.origin;
  } catch {
    return "custom proxy";
  }
}

module.exports = {
  DEFAULT_DOH,
  DEFAULT_NETWORK,
  normalizeNetwork,
  validateNetwork,
  isValidProxyUrl,
  chromiumProxyRules,
  redactProxy,
};
