const { hostFromUrl } = require("./hosts");
const { hostMatchesDomain, isAllowedPageUrl } = require("./sources/registry");

const KIMOCHI_FINAL_HOSTS = [
  "mediafire.com",
  "drive.google.com",
  "drive.usercontent.google.com",
  "pixeldrain.com",
  "mega.nz",
  "buzzheavier.com",
  "vikingfile.com",
  "vik1ngf1le.online",
  "datanodes.to",
];

let activeWindow = null;

function verificationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function isKimochiDownloadPage(value) {
  if (!isAllowedPageUrl("kimochi", value)) return false;
  try {
    const url = new URL(value);
    return /^\/download\/[^/]+\/?$/.test(url.pathname) && !/^\/download\/file\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function classifyKimochiUrl(value) {
  let url;
  try {
    url = new URL(String(value || ""));
  } catch {
    return { kind: "ignore" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { kind: "ignore" };
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (hostMatchesDomain(host, "kimochi.info")) {
    return { kind: "kimochi", url: url.href };
  }
  if (KIMOCHI_FINAL_HOSTS.some((domain) => hostMatchesDomain(host, domain))) {
    return { kind: "final", url: url.href, host };
  }
  return { kind: "unsupported", url: url.href, host };
}

function openKimochiVerification({
  url,
  parentWindow = null,
  timeoutMs = 3 * 60 * 1000,
} = {}) {
  return new Promise((resolve, reject) => {
    if (!isKimochiDownloadPage(url)) {
      reject(verificationError("VERIFY_INVALID_URL", "That is not a Kimochi download page"));
      return;
    }
    if (activeWindow) {
      reject(
        verificationError(
          "VERIFY_BUSY",
          "A Kimochi verification window is already open. Finish or close it first."
        )
      );
      return;
    }

    let BrowserWindow;
    try {
      ({ BrowserWindow } = require("electron"));
    } catch {}
    if (typeof BrowserWindow !== "function") {
      reject(
        verificationError(
          "VERIFY_UNAVAILABLE",
          "The Kimochi verification window is not available in this environment"
        )
      );
      return;
    }

    let settled = false;
    let timer = null;
    let window = null;

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (activeWindow === window) activeWindow = null;
      if (window && !window.isDestroyed()) {
        const closing = window;
        window = null;
        closing.close();
      }
    };

    const succeed = (finalUrl) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ url: finalUrl, host: hostFromUrl(finalUrl) });
    };

    const fail = (code, message) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(verificationError(code, message));
    };

    const inspect = (targetUrl) => {
      const info = classifyKimochiUrl(targetUrl);
      if (info.kind === "final") {
        succeed(info.url);
        return true;
      }
      if (info.kind === "unsupported") {
        fail(
          "VERIFY_UNSUPPORTED",
          "Kimochi verification opened " + (info.host || "an unsupported site") +
            " instead of a supported file host"
        );
        return true;
      }
      return false;
    };

    const parent =
      parentWindow && typeof parentWindow.isDestroyed === "function" && !parentWindow.isDestroyed()
        ? parentWindow
        : null;

    try {
      window = new BrowserWindow({
        width: 1024,
        height: 760,
        minWidth: 720,
        minHeight: 600,
        parent: parent || undefined,
        modal: Boolean(parent),
        show: true,
        title: "Kimochi download verification",
        autoHideMenuBar: true,
        backgroundColor: "#0d100e",
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
          partition: "kimochi-verify",
        },
      });
    } catch (error) {
      reject(
        verificationError(
          "VERIFY_UNAVAILABLE",
          "Could not open the Kimochi verification window: " + (error.message || "unknown error")
        )
      );
      return;
    }

    activeWindow = window;
    timer = setTimeout(() => {
      fail("VERIFY_TIMEOUT", "Kimochi verification timed out");
    }, Math.max(1000, Number(timeoutMs) || 180000));

    window.on("closed", () => {
      if (!settled) {
        settled = true;
        if (timer) clearTimeout(timer);
        if (activeWindow === window) activeWindow = null;
        reject(verificationError("VERIFY_CANCELLED", "Kimochi verification was closed"));
      }
    });

    const contents = window.webContents;
    contents.setWindowOpenHandler(() => ({ action: "deny" }));

    contents.on("will-navigate", (event, targetUrl) => {
      if (inspect(targetUrl)) event.preventDefault();
    });

    contents.on("will-redirect", (event, targetUrl, _isInPlace, isMainFrame) => {
      if (isMainFrame === false) return;
      if (inspect(targetUrl)) event.preventDefault();
    });

    contents.on("did-navigate", (_event, targetUrl) => {
      inspect(targetUrl);
    });

    contents.on("did-fail-load", (_event, errorCode, errorDescription, _validatedUrl, isMainFrame) => {
      if (isMainFrame === false || errorCode === -3) return;
      fail(
        "VERIFY_LOAD_FAILED",
        "Kimochi verification failed to load" +
          (errorDescription ? ": " + errorDescription : "")
      );
    });

    window.loadURL(url).catch((error) => {
      if (settled || (error && error.code === "ERR_ABORTED")) return;
      fail(
        "VERIFY_LOAD_FAILED",
        "Kimochi verification failed to load" + (error && error.message ? ": " + error.message : "")
      );
    });
  });
}

function cancelKimochiVerification() {
  const window = activeWindow;
  if (!window) return false;
  try {
    if (!window.isDestroyed()) window.close();
    if (activeWindow === window) activeWindow = null;
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  KIMOCHI_FINAL_HOSTS,
  cancelKimochiVerification,
  classifyKimochiUrl,
  isKimochiDownloadPage,
  openKimochiVerification,
};
