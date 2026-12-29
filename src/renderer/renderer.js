const api = window.ryuudm;

const state = {
  jobs: [],
  settings: null,
  view: "home",
  theme: "light",
  appVersion: "",
  update: null,
  updateDismissedVersion: "",
  netNoticeDismissed: false,
  queue: {
    filter: "all",
    query: "",
  },
  sourceFinder: {
    input: "",
    title: "",
    query: "",
    results: [],
    loading: false,
    resolvingKey: "",
    searched: false,
    searchFailed: false,
    ticket: 0,
  },
  home: {
    loaded: false,
    loading: false,
    failed: false,
    data: null,
    ticket: 0,
  },
  library: {
    loaded: false,
    loading: false,
    failed: false,
    items: [],
    byUrl: new Map(),
    query: "",
    sort: "updated",
    page: 0,
    totalPages: 0,
    total: 0,
    hasMore: false,
    ticket: 0,
    lastRequest: null,
    adding: new Set(),
    favoriteSaving: new Set(),
    mode: "catalog",
    favoriteQuery: "",
    favoriteSort: "updated",
    categories: [],
    tags: [],
    tagMatch: "all",
    minViews: 0,
    emptyAction: "none",
    favoriteEmptyAction: "none",
    presetSaving: false,
    favoriteSignature: "",
  },
  collection: {
    loaded: false,
    loading: false,
    failed: false,
    items: [],
    ticket: 0,
    emptyAction: "browse",
  },
  savedCheck: {
    running: false,
    total: 0,
    checked: 0,
    changed: 0,
    failed: 0,
    failedTargets: 0,
    started: false,
  },
  tagsSearch: {
    results: [],
    query: "",
    loading: false,
    ticket: 0,
  },
  blacklistSearch: {
    results: [],
    query: "",
    loading: false,
    ticket: 0,
  },
  game: {
    item: null,
    url: "",
    origin: "home",
    originEl: null,
    scrollTop: 0,
    details: null,
    loading: false,
    failed: false,
    adding: false,
    ticket: 0,
  },
};

const els = {
  appMain: document.querySelector(".app-main"),
  addForm: document.getElementById("add-form"),
  links: document.getElementById("links"),
  addButton: document.getElementById("add-button"),
  addError: document.getElementById("add-error"),
  addStatus: document.getElementById("add-status"),
  sourceFinderOpen: document.getElementById("source-finder-open"),
  sourceFinderDialog: document.getElementById("source-finder-dialog"),
  sourceFinderClose: document.getElementById("source-finder-close"),
  sourceFinderForm: document.getElementById("source-finder-form"),
  sourceFinderGame: document.getElementById("source-finder-game"),
  sourceFinderQuery: document.getElementById("source-finder-query"),
  sourceFinderSearch: document.getElementById("source-finder-search"),
  sourceFinderStatus: document.getElementById("source-finder-status"),
  sourceFinderError: document.getElementById("source-finder-error"),
  sourceFinderResults: document.getElementById("source-finder-results"),
  jobList: document.getElementById("job-list"),
  queueEmpty: document.getElementById("queue-empty"),
  queueNoMatch: document.getElementById("queue-no-match"),
  queueReset: document.getElementById("queue-reset"),
  queueSearch: document.getElementById("queue-search"),
  queuePauseAll: document.getElementById("queue-pause-all"),
  queueResumeAll: document.getElementById("queue-resume-all"),
  queueClearFinished: document.getElementById("queue-clear-finished"),
  queueSummary: document.getElementById("queue-summary"),
  footerStatus: document.getElementById("footer-status"),
  footerVersion: document.getElementById("footer-version"),
  netBanner: document.getElementById("net-banner"),
  netBannerClose: document.getElementById("net-banner-close"),
  template: document.getElementById("job-template"),
  settingsDialog: document.getElementById("settings-dialog"),
  openSettings: document.getElementById("open-settings"),
  themeToggle: document.getElementById("theme-toggle"),
  downloadConcurrency: document.getElementById("download-concurrency"),
  autoExtract: document.getElementById("auto-extract"),
  keepArchives: document.getElementById("keep-archives"),
  downloadSettingsError: document.getElementById("download-settings-error"),
  networkMode: document.getElementById("network-mode"),
  networkModeHelp: document.getElementById("network-mode-help"),
  customProxyField: document.getElementById("custom-proxy-field"),
  customProxyUrl: document.getElementById("custom-proxy-url"),
  proxyDownloads: document.getElementById("proxy-downloads"),
  networkTest: document.getElementById("network-test"),
  networkTestStatus: document.getElementById("network-test-status"),
  networkError: document.getElementById("network-error"),
  settingsClose: document.getElementById("settings-close"),
  openLogs: document.getElementById("open-logs"),
  welcomeDialog: document.getElementById("welcome-dialog"),
  welcomeDir: document.getElementById("welcome-dir"),
  welcomeChoose: document.getElementById("welcome-choose"),
  welcomeConcurrency: document.getElementById("welcome-concurrency"),
  welcomeAutoExtract: document.getElementById("welcome-auto-extract"),
  welcomeKeepArchives: document.getElementById("welcome-keep-archives"),
  welcomeTheme: document.getElementById("welcome-theme"),
  welcomeNetworkMode: document.getElementById("welcome-network-mode"),
  welcomeNetworkHelp: document.getElementById("welcome-network-help"),
  welcomeProxyField: document.getElementById("welcome-proxy-field"),
  welcomeProxyUrl: document.getElementById("welcome-proxy-url"),
  welcomeProxyDownloads: document.getElementById("welcome-proxy-downloads"),
  welcomeError: document.getElementById("welcome-error"),
  welcomeStart: document.getElementById("welcome-start"),
  downloadDir: document.getElementById("download-dir"),
  chooseDir: document.getElementById("choose-dir"),
  fallbackSources: document.getElementById("fallback-sources"),
  fallbackSettingsError: document.getElementById("fallback-settings-error"),
  priorityList: document.getElementById("priority-list"),
  openDownloads: document.getElementById("open-downloads"),
  headerSearch: document.getElementById("header-search"),
  viewHome: document.getElementById("view-home"),
  viewQueue: document.getElementById("view-queue"),
  viewLibrary: document.getElementById("view-library"),
  viewCollection: document.getElementById("view-collection"),
  viewGame: document.getElementById("view-game"),
  collectionSummary: document.getElementById("collection-summary"),
  collectionCheck: document.getElementById("collection-check"),
  collectionRetryFailed: document.getElementById("collection-retry-failed"),
  collectionStatus: document.getElementById("collection-status"),
  collectionError: document.getElementById("collection-error"),
  collectionLoad: document.getElementById("collection-load"),
  collectionEmpty: document.getElementById("collection-empty"),
  collectionEmptyTitle: document.getElementById("collection-empty-title"),
  collectionEmptyBody: document.getElementById("collection-empty-body"),
  collectionEmptyAction: document.getElementById("collection-empty-action"),
  collectionList: document.getElementById("collection-list"),
  favoritesWatch: document.getElementById("favorites-watch"),
  favoritesWatchStatus: document.getElementById("favorites-watch-status"),
  favoritesCheck: document.getElementById("favorites-check"),
  favoritesRetryFailed: document.getElementById("favorites-retry-failed"),
  favoritesWatchError: document.getElementById("favorites-watch-error"),
  gameBack: document.getElementById("game-back"),
  gameCover: document.getElementById("game-cover"),
  gameCoverEmpty: document.getElementById("game-cover-empty"),
  gameDetailTitle: document.getElementById("game-detail-title"),
  gameDetailMeta: document.getElementById("game-detail-meta"),
  gameDetailLangs: document.getElementById("game-detail-langs"),
  gameDetailTagsWrap: document.getElementById("game-detail-tags-wrap"),
  gameDetailTags: document.getElementById("game-detail-tags"),
  gameDetailDeveloper: document.getElementById("game-detail-developer"),
  gameAddButton: document.getElementById("game-add-button"),
  gameFavoriteButton: document.getElementById("game-favorite-button"),
  gameOpenPage: document.getElementById("game-open-page"),
  gameCopyTitle: document.getElementById("game-copy-title"),
  gameDetailNote: document.getElementById("game-detail-note"),
  gameActionStatus: document.getElementById("game-action-status"),
  gameActionError: document.getElementById("game-action-error"),
  gameLoadStatus: document.getElementById("game-load-status"),
  gameLoadError: document.getElementById("game-load-error"),
  gameLoadErrorText: document.getElementById("game-load-error-text"),
  gameRetry: document.getElementById("game-retry"),
  gameDescriptionSection: document.getElementById("game-description-section"),
  gameDescription: document.getElementById("game-description"),
  gameMirrorsSection: document.getElementById("game-mirrors-section"),
  gameMirrorSections: document.getElementById("game-mirror-sections"),
  homeStatus: document.getElementById("home-status"),
  homeError: document.getElementById("home-error"),
  homeRetryWrap: document.getElementById("home-retry-wrap"),
  homeRetry: document.getElementById("home-retry"),
  homeEmpty: document.getElementById("home-empty"),
  homeLibrary: document.getElementById("home-library"),
  homeSections: document.getElementById("home-sections"),
  homeTags: document.getElementById("home-tags"),
  homeTagCloud: document.getElementById("home-tag-cloud"),
  quickPaths: document.getElementById("quick-paths"),
  gameForm: document.getElementById("game-form"),
  gameQuery: document.getElementById("game-query"),
  gameSort: document.getElementById("game-sort"),
  gameSearchButton: document.getElementById("game-search-button"),
  gameStatus: document.getElementById("game-status"),
  gameError: document.getElementById("game-error"),
  gameEmpty: document.getElementById("game-empty"),
  gameEmptyTitle: document.getElementById("game-empty-title"),
  gameEmptyBody: document.getElementById("game-empty-body"),
  gameClear: document.getElementById("game-clear"),
  gameGrid: document.getElementById("game-grid"),
  gameMore: document.getElementById("game-more"),
  gameRetry: document.getElementById("game-retry"),
  gameTemplate: document.getElementById("game-template"),
  resultCount: document.getElementById("result-count"),
  resultsCaption: document.getElementById("results-caption"),
  resultsHeading: document.getElementById("results-heading"),
  favoritesMode: document.getElementById("favorites-mode"),
  presetName: document.getElementById("preset-name"),
  presetSave: document.getElementById("preset-save"),
  presetStatus: document.getElementById("preset-status"),
  presetError: document.getElementById("preset-error"),
  presetEmpty: document.getElementById("preset-empty"),
  presetList: document.getElementById("preset-list"),
  filtersOpen: document.getElementById("filters-open"),
  filtersCount: document.getElementById("filters-count"),
  filtersClose: document.getElementById("filters-close"),
  filtersPanel: document.getElementById("filters-panel"),
  filtersHeading: document.getElementById("filters-heading"),
  languageFilter: document.getElementById("language-filter"),
  tagChips: document.getElementById("tag-chips"),
  viewsFilter: document.getElementById("views-filter"),
  filtersClear: document.getElementById("filters-clear"),
  tagSearchInput: document.getElementById("tag-search-input"),
  tagStatus: document.getElementById("tag-status"),
  tagError: document.getElementById("tag-error"),
  tagRetry: document.getElementById("tag-retry"),
  tagResults: document.getElementById("tag-results"),
  tagMatchAll: document.getElementById("tag-match-all"),
  tagMatchAny: document.getElementById("tag-match-any"),
  libraryPopularTags: document.getElementById("library-popular-tags"),
  blacklistInput: document.getElementById("blacklist-input"),
  blacklistStatus: document.getElementById("blacklist-status"),
  blacklistError: document.getElementById("blacklist-error"),
  blacklistRetry: document.getElementById("blacklist-retry"),
  blacklistChips: document.getElementById("blacklist-chips"),
  blacklistResults: document.getElementById("blacklist-results"),
  openGuide: document.getElementById("open-guide"),
  welcomeGuide: document.getElementById("welcome-guide"),
  updateBanner: document.getElementById("update-banner"),
  updateBannerTitle: document.getElementById("update-banner-title"),
  updateBannerText: document.getElementById("update-banner-text"),
  updateBannerProgress: document.getElementById("update-banner-progress"),
  updateBannerActions: document.getElementById("update-banner-actions"),
  updateBannerPrimary: document.getElementById("update-banner-primary"),
  updateBannerLater: document.getElementById("update-banner-later"),
  autoCheckUpdates: document.getElementById("auto-check-updates"),
  updateCurrentVersion: document.getElementById("update-current-version"),
  updateCheckNow: document.getElementById("update-check-now"),
  updateOpenRelease: document.getElementById("update-open-release"),
  updateSettingsStatus: document.getElementById("update-settings-status"),
  updateSettingsProgress: document.getElementById("update-settings-progress"),
  updateReleaseNotes: document.getElementById("update-release-notes"),
  updateSettingsActions: document.getElementById("update-settings-actions"),
  updateSettingsPrimary: document.getElementById("update-settings-primary"),
  guideDialog: document.getElementById("guide-dialog"),
  guideClose: document.getElementById("guide-close"),
  guideSelect: document.getElementById("guide-select"),
  guideNav: document.getElementById("guide-nav"),
  guideContent: document.getElementById("guide-content"),
};

const viewTabs = [...document.querySelectorAll(".view-tab")];
const guideSections = [...document.querySelectorAll("[data-guide-section]")];
const guideNavButtons = [...document.querySelectorAll("[data-guide-nav]")];

const gameDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const rows = new Map();
const gameCache = new Map();
const GAME_CACHE_LIMIT = 30;

const STATUS_LABELS = {
  pending: "Waiting",
  resolving: "Resolving mirrors",
  verifying: "Verifying",
  downloading: "Downloading",
  extracting: "Extracting",
  paused: "Paused",
  completed: "Done",
  failed: "Failed",
  unsupported: "Not supported",
};

const FAILURE_STAGE_LABELS = {
  page: "Game page",
  resolve: "Mirror link",
  verify: "Source verification",
  download: "Download",
};

const SOURCE_OPTIONS = [
  { id: "wwx", label: "WWX Games", domain: "wwxgames.com" },
  { id: "otomi", label: "Otomi Games", domain: "otomi-games.com" },
  { id: "kimochi", label: "Kimochi", domain: "kimochi.info" },
];

const SOURCE_LABELS = {
  ryuugames: "Ryuugames",
  ...Object.fromEntries(SOURCE_OPTIONS.map((source) => [source.id, source.label])),
};

const HOST_ORDER_FALLBACK = [
  "PixelDrain",
  "Mediafire",
  "Buzzheavier",
  "VikingFile",
  "RyuuCloud",
  "Mega",
  "Datanodes",
];

const QUICK_PATHS = [
  {
    category: 123,
    code: "JP",
    name: "Japanese",
    sort: "newest",
  },
  {
    category: 903,
    code: "EN",
    name: "English",
    sort: "newest",
  },
  {
    category: 22377,
    code: "MTL",
    name: "Machine translation",
    sort: "newest",
  },
  {
    category: 0,
    code: "ALL",
    name: "All games",
    sort: "updated",
  },
];

const TOP_TAGS = [
  { id: 245, name: "Big Breast Heroine" },
  { id: 5, name: "VN" },
  { id: 160, name: "Fantasy" },
  { id: 138, name: "Nukige" },
  { id: 21598, name: "ADV" },
  { id: 159, name: "Adventure" },
  { id: 21818, name: "Animated" },
  { id: 620, name: "RPGM" },
];

const NETWORK_MODE_HELP = {
  direct: "Uses the normal connection. No proxy is started.",
  "builtin-bypass":
    "Bypasses ISP DNS and SNI blocks locally without external servers.",
  "custom-proxy": "Routes catalog traffic through a local HTTP or SOCKS5 proxy.",
};

function formatCount(value) {
  return Number(value || 0).toLocaleString("en-US");
}

function formatBytes(value) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return (unit === 0 ? size : size.toFixed(size >= 100 ? 0 : 1)) + " " + units[unit];
}

function formatSpeed(bytesPerSecond) {
  if (!bytesPerSecond || bytesPerSecond < 1) return "";
  return formatBytes(bytesPerSecond) + "/s";
}

function shortenLink(link) {
  try {
    return new URL(link).pathname.replace(/^\/|\/$/g, "");
  } catch {
    return link;
  }
}

function sourceResultUrl(link) {
  try {
    const url = new URL(link);
    const host = url.hostname.replace(/^www\./i, "");
    return (host + url.pathname).replace(/\/$/, "");
  } catch {
    return link;
  }
}

function sourceLabelFor(sourceId, fallback) {
  return SOURCE_LABELS[sourceId] || fallback || "";
}

function titleQueryFromUrl(value) {
  try {
    const url = new URL(value);
    const slug = decodeURIComponent(url.pathname.replace(/^\/+|\/+$/g, "").split("/").pop() || "");
    return slug.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  } catch {
    return "";
  }
}

function isRyuugamesPageUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return host === "ryuugames.com" || host.endsWith(".ryuugames.com");
  } catch {
    return false;
  }
}

const DIRECT_LINK_HOSTS = [
  "mega.nz",
  "mediafire.com",
  "pixeldrain.com",
  "buzzheavier.com",
  "vikingfile.com",
  "vik1ngf1le.online",
  "datanodes.to",
  "cloud.ryuugames.com",
];

function isSupportedLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "ryuugames.com" || host.endsWith(".ryuugames.com")) return true;
    return DIRECT_LINK_HOSTS.some(
      (entry) => host === entry || host.endsWith("." + entry)
    );
  } catch {
    return false;
  }
}

function parseLinks(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function buildRow() {
  const node = els.template.content.firstElementChild.cloneNode(true);
  return node;
}

function rowParts(el) {
  return {
    title: el.querySelector(".job-title"),
    meta: el.querySelector(".job-meta"),
    status: el.querySelector(".job-status"),
    track: el.querySelector(".progress-track"),
    fill: el.querySelector(".progress-fill"),
    progressText: el.querySelector(".progress-text"),
    error: el.querySelector(".job-error"),
    failuresWrap: el.querySelector(".job-failures-wrap"),
    failures: el.querySelector(".job-failures"),
    pause: el.querySelector('[data-action="pause"]'),
    findSource: el.querySelector('[data-action="find-source"]'),
    retry: el.querySelector('[data-action="retry"]'),
    folder: el.querySelector('[data-action="folder"]'),
    remove: el.querySelector('[data-action="remove"]'),
  };
}

function renderJobFailures(parts, job) {
  const failures =
    ["failed", "unsupported"].includes(job.status) && Array.isArray(job.failures)
      ? job.failures.filter((failure) => failure && typeof failure === "object")
      : [];
  if (!failures.length) {
    parts.failuresWrap.hidden = true;
    parts.failuresWrap.dataset.signature = "";
    parts.failures.textContent = "";
    return;
  }

  const signature = JSON.stringify(
    failures.map((failure) => [
      failure.host || "",
      failure.label || "",
      failure.stage || "",
      failure.message || "",
      failure.sourceId || "",
      failure.sourceLabel || "",
      failure.group || "",
    ])
  );
  if (parts.failuresWrap.dataset.signature === signature) return;
  parts.failuresWrap.dataset.signature = signature;
  parts.failuresWrap.hidden = false;
  parts.failures.textContent = "";

  for (const failure of failures) {
    const item = document.createElement("li");
    item.className = "job-failure";

    const head = document.createElement("div");
    head.className = "job-failure-head";

    const name = document.createElement("span");
    name.className = "job-failure-name";
    const rawName = failure.label || failure.host || "Mirror";
    const sourceLabel =
      failure.sourceId && failure.sourceId !== "ryuugames"
        ? failure.sourceLabel || sourceLabelFor(failure.sourceId)
        : "";
    name.textContent =
      sourceLabel && !rawName.toLowerCase().includes(sourceLabel.toLowerCase())
        ? rawName + " (" + sourceLabel + ")"
        : rawName;

    const stage = document.createElement("span");
    stage.className = "job-failure-stage";
    const stageLabel = FAILURE_STAGE_LABELS[failure.stage] || failure.stage || "Attempt";
    stage.textContent = failure.group ? stageLabel + " \u00b7 " + failure.group : stageLabel;

    head.append(name, stage);

    const message = document.createElement("p");
    message.className = "job-failure-message";
    message.textContent = failure.message || "The attempt failed.";

    item.append(head, message);

    const ryuugamesFailure = !failure.sourceId || failure.sourceId === "ryuugames";
    if (failure.host && ryuugamesFailure) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "btn btn-small";
      retry.dataset.action = "retry-host";
      retry.dataset.host = failure.host;
      retry.textContent = "Retry this host";
      retry.setAttribute(
        "aria-label",
        "Retry this host: " + (failure.label || failure.host)
      );
      item.appendChild(retry);
    }

    parts.failures.appendChild(item);
  }
}

function updateRow(el, job) {
  const parts = rowParts(el);
  const label = STATUS_LABELS[job.status] || job.status;
  const title = job.title || shortenLink(job.input);

  parts.title.textContent = title;

  const meta = [];
  const hostRelevant =
    job.host &&
    ["downloading", "extracting", "paused", "completed"].includes(job.status);
  if (hostRelevant) meta.push(job.host);
  const currentSourceLabel = job.sourceLabel || sourceLabelFor(job.sourceId);
  const sourceIsOther =
    job.sourceId &&
    job.sourceId !== "ryuugames" &&
    currentSourceLabel &&
    currentSourceLabel !== "Ryuugames";
  if (
    sourceIsOther &&
    ["downloading", "extracting", "paused", "completed", "verifying"].includes(job.status)
  ) {
    meta.push("via " + currentSourceLabel);
  } else if (!job.sourceId && job.preferredSourceId) {
    const preferredLabel = sourceLabelFor(job.preferredSourceId);
    if (preferredLabel) meta.push(preferredLabel + " first");
  }
  if (job.total) meta.push(formatBytes(job.total));
  else if (job.sizeText) meta.push(job.sizeText);
  if (job.mirrors && job.mirrors.length) {
    meta.push(job.mirrors.length + (job.mirrors.length === 1 ? " mirror" : " mirrors"));
  }
  if (job.status === "failed" && job.tried && job.tried.length) {
    meta.push(job.tried.length + " hosts tried");
  }
  if (job.filename) meta.push(job.filename);
  parts.meta.textContent = meta.join(" · ");

  parts.status.textContent = label;
  parts.status.dataset.state = job.status;

  const total = Number.isFinite(job.total) && job.total > 0 ? job.total : null;
  const received = Number(job.received) || 0;
  const extracting = job.status === "extracting";
  const extractPercent =
    extracting && Number.isFinite(job.extractProgress)
      ? Math.max(0, Math.min(100, Number(job.extractProgress)))
      : null;
  const progress =
    job.status === "completed"
      ? 100
      : extracting
        ? extractPercent || 0
        : Math.max(0, Math.min(100, Number(job.progress) || 0));
  const downloading = job.status === "downloading";

  parts.track.setAttribute("aria-valuenow", String(progress));
  if (extracting && extractPercent !== null) {
    parts.track.setAttribute("aria-valuetext", Math.round(extractPercent) + "%");
  } else if (total) {
    parts.track.setAttribute("aria-valuetext", progress + "%");
  } else if (extracting || downloading) {
    parts.track.setAttribute("aria-valuetext", "Working, size not reported");
  } else {
    parts.track.setAttribute("aria-valuetext", label);
  }

  const verifying = job.status === "verifying";
  const indeterminate =
    (downloading && !total) || (extracting && extractPercent === null) || verifying;
  if (indeterminate) {
    parts.fill.classList.add("indeterminate");
    parts.fill.style.width = "";
  } else {
    parts.fill.classList.remove("indeterminate");
    parts.fill.style.width = progress + "%";
  }

  if (downloading) {
    const partsText = [];
    if (total) {
      partsText.push(formatBytes(received) + " of " + formatBytes(total));
    } else if (received > 0) {
      partsText.push(formatBytes(received));
    } else {
      partsText.push("Starting");
    }
    const speed = formatSpeed(job.speed);
    if (speed) partsText.push(speed);
    parts.progressText.textContent = partsText.join(" · ");
  } else if (job.status === "resolving") {
    parts.progressText.textContent = "Reading the page and mirror links";
  } else if (verifying) {
    parts.progressText.textContent = "Finish verification in the window that opened";
  } else if (extracting) {
    const base = job.filename ? "Extracting " + job.filename : "Extracting archive";
    parts.progressText.textContent =
      extractPercent === null ? base : base + " · " + Math.round(extractPercent) + "%";
  } else if (job.status === "completed") {
    parts.progressText.textContent = job.filename
      ? "Saved " + job.filename
      : "Download finished";
  } else if (job.status === "paused") {
    parts.progressText.textContent = total
      ? formatBytes(received) + " of " + formatBytes(total) + " paused"
      : job.pendingExtraction
        ? "Extraction stopped"
        : "Paused";
  } else if (job.status === "pending") {
    parts.progressText.textContent = "Waiting for its turn";
  } else {
    parts.progressText.textContent = "";
  }

  if (job.error || job.extractWarning) {
    parts.error.hidden = false;
    parts.error.textContent = job.error || job.extractWarning;
  } else {
    parts.error.hidden = true;
    parts.error.textContent = "";
  }

  renderJobFailures(parts, job);

  const busy =
    job.status === "downloading" ||
    job.status === "resolving" ||
    job.status === "verifying" ||
    job.status === "extracting";
  const paused = job.status === "paused";
  parts.pause.hidden = !(busy || paused);
  parts.pause.textContent = paused
    ? "Resume"
    : verifying
      ? "Cancel"
      : extracting
        ? "Stop"
        : "Pause";
  parts.pause.disabled = false;

  parts.findSource.hidden = !(
    ["failed", "unsupported"].includes(job.status) && isRyuugamesPageUrl(job.input)
  );
  parts.retry.hidden = !["failed", "unsupported", "completed"].includes(job.status);
  const failedWithReason =
    ["failed", "unsupported"].includes(job.status) &&
    Array.isArray(job.failures) &&
    job.failures.length > 0;
  parts.retry.textContent = job.extractWarning
    ? "Retry extract"
    : failedWithReason
      ? "Retry all"
      : "Retry";
  parts.folder.hidden = job.status !== "completed";
  parts.remove.disabled = false;
}

const QUEUE_FILTERS = {
  all: () => true,
  active: (job) =>
    ["pending", "resolving", "verifying", "downloading", "extracting"].includes(job.status),
  paused: (job) => job.status === "paused",
  done: (job) => job.status === "completed",
  failed: (job) => job.status === "failed" || job.status === "unsupported",
};

function queueJobMatches(job) {
  const filter = QUEUE_FILTERS[state.queue.filter] || QUEUE_FILTERS.all;
  if (!filter(job)) return false;
  const query = state.queue.query.trim().toLowerCase();
  if (!query) return true;
  const text = [
    job.title,
    job.filename,
    job.host,
    job.input,
    job.sourceLabel,
    sourceLabelFor(job.sourceId),
    sourceLabelFor(job.preferredSourceId),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return text.includes(query);
}

function syncQueueControls(jobs) {
  for (const button of document.querySelectorAll("[data-queue-filter]")) {
    const active = button.dataset.queueFilter === state.queue.filter;
    button.setAttribute("aria-pressed", active ? "true" : "false");
  }
  els.queuePauseAll.disabled = !jobs.some((job) =>
    ["pending", "resolving", "verifying", "downloading", "extracting"].includes(job.status)
  );
  els.queueResumeAll.disabled = !jobs.some((job) => job.status === "paused");
  els.queueClearFinished.disabled = !jobs.some((job) =>
    ["completed", "failed", "unsupported"].includes(job.status)
  );
}

function renderJobs() {
  const jobs = state.jobs;
  const visible = jobs.filter(queueJobMatches);
  const jobIds = new Set(jobs.map((job) => job.id));
  const visibleIds = new Set(visible.map((job) => job.id));

  els.queueEmpty.hidden = jobs.length > 0;
  els.queueNoMatch.hidden = jobs.length === 0 || visible.length > 0;

  for (const [id, el] of rows) {
    if (!jobIds.has(id)) {
      el.remove();
      rows.delete(id);
    } else if (!visibleIds.has(id)) {
      el.hidden = true;
      if (el.parentNode) el.remove();
    }
  }

  visible.forEach((job, index) => {
    let el = rows.get(job.id);
    if (!el) {
      el = buildRow();
      el.dataset.id = job.id;
      rows.set(job.id, el);
    }
    el.hidden = false;
    updateRow(el, job);
    const current = els.jobList.children[index];
    if (current !== el) {
      els.jobList.insertBefore(el, current || null);
    }
  });

  const counts = {
    downloading: 0,
    resolving: 0,
    verifying: 0,
    extracting: 0,
    pending: 0,
    paused: 0,
    completed: 0,
    failed: 0,
  };
  for (const job of jobs) {
    if (counts[job.status] !== undefined) counts[job.status] += 1;
  }
  const summary = [];
  if (counts.downloading) summary.push(counts.downloading + " downloading");
  if (counts.resolving) summary.push(counts.resolving + " resolving");
  if (counts.verifying) summary.push(counts.verifying + " verifying");
  if (counts.extracting) summary.push(counts.extracting + " extracting");
  if (counts.pending) summary.push(counts.pending + " waiting");
  if (counts.paused) summary.push(counts.paused + " paused");
  if (counts.completed) summary.push(counts.completed + " done");
  if (counts.failed) summary.push(counts.failed + " failed");
  els.queueSummary.textContent = summary.join(" \u00b7 ");
  syncQueueControls(jobs);

  const active =
    counts.downloading + counts.resolving + counts.verifying + counts.extracting;
  els.footerStatus.textContent = active > 0 ? "Working on " + active + " download" + (active === 1 ? "" : "s") : "Ready";
}

function normalizeGameUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    return (host + url.pathname).replace(/\/+$/, "").toLowerCase();
  } catch {
    return String(value).trim().toLowerCase();
  }
}

function linkKey(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    const pathname = url.pathname.replace(/\/+$/, "");
    if (host === "ryuugames.com" || host.endsWith(".ryuugames.com")) {
      return (host + pathname).toLowerCase();
    }
    return host + pathname + url.search + url.hash;
  } catch {
    return String(value || "").trim().toLowerCase();
  }
}

function jobForUrl(url) {
  const target = linkKey(url);
  return state.jobs.find((job) => linkKey(job.input) === target);
}

function favoriteList() {
  const list = state.settings && state.settings.favorites;
  return Array.isArray(list) ? list : [];
}

function favoriteWatchSignature(list) {
  const entries = Array.isArray(list) ? list : [];
  return entries
    .map((entry) =>
      [
        entry.url || "",
        entry.postId || 0,
        entry.lastCheckedAt || 0,
        entry.updateAvailable ? 1 : 0,
        entry.updateReason || "",
        entry.latestModifiedAt || "",
        entry.latestSize || "",
        entry.lastCheckError || "",
        entry.sourceModifiedAt || "",
      ].join("~")
    )
    .join("|");
}

function favoriteBaselineTime(updatedAt) {
  const text = String(updatedAt || "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  return match ? match[1] : "";
}

function favoriteForUrl(url) {
  const target = normalizeGameUrl(url);
  if (!target) return null;
  return favoriteList().find((entry) => normalizeGameUrl(entry.url) === target) || null;
}

function favoriteFromItem(item, details) {
  const info = details && typeof details === "object" ? details : {};
  const postId = Number(item.postId) || Number(info.id) || 0;
  const updatedAt = String(item.updatedAt || "").trim();
  const title = String(info.title || item.title || "Game").trim().slice(0, 300);
  return {
    url: item.url,
    postId: postId > 0 ? Math.round(postId) : 0,
    title,
    image: String(info.cover || item.image || "").trim().slice(0, 1000),
    languages: Array.isArray(item.languages) ? [...item.languages] : [],
    updatedAt,
    updatedLabel: String(item.updatedLabel || "").trim(),
    views: Math.max(0, Number(item.views) || 0),
    addedAt: Date.now(),
    sourceModifiedAt: favoriteBaselineTime(updatedAt),
    sourceSize: "",
    sourceTitle: title,
    lastCheckedAt: 0,
    lastCheckError: "",
    updateAvailable: false,
    updateReason: "",
    latestModifiedAt: "",
    latestSize: "",
  };
}

function setGameNote(message, stateName) {
  els.gameDetailNote.textContent = message || "";
  if (stateName) els.gameDetailNote.dataset.state = stateName;
  else els.gameDetailNote.removeAttribute("data-state");
}

function syncFavoriteButtons() {
  for (const button of document.querySelectorAll(".game-favorite")) {
    const url = button.dataset.url;
    if (!url) continue;
    const key = normalizeGameUrl(url);
    const saved = Boolean(favoriteForUrl(url));
    const saving = state.library.favoriteSaving.has(key);
    button.disabled = saving;
    button.textContent = saving ? "Saving..." : saved ? "Saved" : "Save";
    button.setAttribute("aria-pressed", saved ? "true" : "false");
    button.setAttribute(
      "aria-label",
      (saved ? "Remove " : "Save ") + (button.dataset.title || "game") +
        (saved ? " from favorites" : " to favorites")
    );
  }
}

function renderGameFavorite() {
  const game = state.game;
  if (!game.item) {
    els.gameFavoriteButton.disabled = true;
    els.gameFavoriteButton.textContent = "Save";
    els.gameFavoriteButton.setAttribute("aria-pressed", "false");
    return;
  }
  const key = normalizeGameUrl(game.url);
  const saved = Boolean(favoriteForUrl(game.url));
  const saving = state.library.favoriteSaving.has(key);
  els.gameFavoriteButton.disabled = saving;
  els.gameFavoriteButton.textContent = saving ? "Saving..." : saved ? "Saved" : "Save";
  els.gameFavoriteButton.setAttribute("aria-pressed", saved ? "true" : "false");
  els.gameFavoriteButton.setAttribute(
    "aria-label",
    saved ? "Remove this game from favorites" : "Save this game to favorites"
  );
}

async function toggleFavorite(item, details) {
  if (!item || !item.url) return;
  const key = normalizeGameUrl(item.url);
  if (!key || state.library.favoriteSaving.has(key)) return;

  const list = favoriteList();
  const existing = list.some((entry) => normalizeGameUrl(entry.url) === key);
  let next;
  if (existing) {
    next = list.filter((entry) => normalizeGameUrl(entry.url) !== key);
  } else {
    if (list.length >= 500) {
      const message = "You can save up to 500 games.";
      if (state.view === "game") setGameNote(message, "error");
      else els.footerStatus.textContent = message;
      return;
    }
    next = [favoriteFromItem(item, details), ...list];
  }

  state.library.favoriteSaving.add(key);
  syncFavoriteButtons();
  renderGameFavorite();

  try {
    state.settings = await api.updateSettings({ favorites: next });
    state.library.favoriteSignature = favoriteWatchSignature(state.settings.favorites);
    renderSavedCheckUI();
    if (state.library.mode === "favorites") renderFavoritesMode();
    if (state.view === "game") {
      setGameNote(existing ? "Removed from favorites." : "Saved to favorites.", "ok");
    } else {
      els.footerStatus.textContent = existing
        ? "Removed from favorites."
        : "Saved to favorites.";
    }
  } catch (error) {
    const message = cleanErrorMessage(
      error && error.message,
      "Could not save favorites."
    );
    if (state.view === "game") setGameNote(message, "error");
    else els.footerStatus.textContent = message;
  } finally {
    state.library.favoriteSaving.delete(key);
    syncFavoriteButtons();
    renderGameFavorite();
  }
}

function formatGameDate(iso, fallback) {
  if (iso) {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    const date = day
      ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
      : new Date(iso);
    if (!Number.isNaN(date.getTime())) return gameDateFormatter.format(date);
  }
  if (fallback) return fallback.replace(/^Updated\s*\u00b7\s*/i, "");
  return "";
}

function formatTimestamp(ms) {
  const number = Number(ms);
  if (!Number.isFinite(number) || number <= 0) return "";
  return gameDateFormatter.format(new Date(number));
}

function gameMeta(item) {
  const parts = [];
  const date = formatGameDate(item.updatedAt, item.updatedLabel);
  if (date) parts.push("Updated \u00b7 " + date);
  if (item.views > 0) parts.push(formatCount(item.views) + " views");
  return parts.join(" \u00b7 ");
}

function gameDate(item) {
  return formatGameDate(item.updatedAt, item.updatedLabel);
}

function cleanErrorMessage(message, fallback) {
  const text = String(message || "")
    .replace(/^Error invoking remote method '[^']+':\s*/i, "")
    .replace(/^Error:\s*/i, "")
    .trim();
  return text || fallback;
}

function cachedGameDetails(url) {
  return gameCache.get(normalizeGameUrl(url)) || null;
}

function storeGameDetails(url, details) {
  const key = normalizeGameUrl(url);
  gameCache.set(key, details);
  while (gameCache.size > GAME_CACHE_LIMIT) {
    const oldest = gameCache.keys().next().value;
    if (oldest === undefined) break;
    gameCache.delete(oldest);
  }
}

function gameDetailMeta(item, details) {
  const parts = [];
  if (details && details.size) parts.push(details.size);
  if (details && details.releasedAt) {
    const released = formatGameDate(details.releasedAt);
    if (released) parts.push("Released " + released);
  }
  const updated = details && details.modifiedAt
    ? formatGameDate(details.modifiedAt)
    : formatGameDate(item.updatedAt, item.updatedLabel);
  if (updated) parts.push("Updated " + updated);
  if (item.views > 0) parts.push(formatCount(item.views) + " views");
  return parts.join(" \u00b7 ");
}

function renderGameLanguages(item) {
  els.gameDetailLangs.textContent = "";
  const languages = Array.isArray(item.languages) ? item.languages : [];
  for (const language of languages) {
    const chip = document.createElement("span");
    chip.className = "game-lang";
    chip.textContent = language;
    els.gameDetailLangs.appendChild(chip);
  }
  els.gameDetailLangs.hidden = languages.length === 0;
}

function renderGameTags(details) {
  const tags = details && Array.isArray(details.tags) ? details.tags : [];
  els.gameDetailTags.textContent = "";
  for (const tag of tags) {
    const li = document.createElement("li");
    const id = Number(tag.id);
    if (Number.isInteger(id) && id > 0 && tag.name) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "game-detail-tag";
      button.dataset.tagId = String(id);
      button.dataset.tagName = tag.name;
      button.setAttribute("aria-label", "Browse games tagged " + tag.name);
      button.textContent = tag.name;
      li.appendChild(button);
    } else {
      const label = document.createElement("span");
      label.className = "game-detail-tag";
      label.textContent = tag.name;
      li.appendChild(label);
    }
    els.gameDetailTags.appendChild(li);
  }
  els.gameDetailTagsWrap.hidden = tags.length === 0;
}

function renderGameDescription(details) {
  const text = details && details.description ? details.description : "";
  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n/g, " ").trim())
    .filter(Boolean);

  els.gameDescription.textContent = "";
  for (const block of blocks) {
    const paragraph = document.createElement("p");
    paragraph.textContent = block;
    els.gameDescription.appendChild(paragraph);
  }
  els.gameDescriptionSection.hidden = blocks.length === 0;
}

function renderGameMirrors(details) {
  let sections =
    details && Array.isArray(details.mirrorSections) ? details.mirrorSections : [];
  if (
    !sections.length &&
    details &&
    Array.isArray(details.mirrorGroups) &&
    details.mirrorGroups.length
  ) {
    sections = [{ title: "", groups: details.mirrorGroups }];
  }

  els.gameMirrorSections.textContent = "";
  let count = 0;

  for (const section of sections) {
    const groups = Array.isArray(section.groups) ? section.groups : [];
    if (!groups.length) continue;

    const wrap = document.createElement("div");
    wrap.className = "mirror-section";

    const title = String(section.title || "").trim();
    if (title) {
      const heading = document.createElement("h3");
      heading.className = "mirror-section-title";
      heading.textContent = title;
      wrap.appendChild(heading);
    }

    const grid = document.createElement("div");
    grid.className = "mirror-groups";

    for (const group of groups) {
      const mirrors = Array.isArray(group.mirrors) ? group.mirrors : [];
      if (!mirrors.length) continue;

      const box = document.createElement("div");
      box.className = "mirror-group";

      const heading = document.createElement(title ? "h4" : "h3");
      heading.textContent = group.name;
      box.appendChild(heading);

      const list = document.createElement("ul");
      list.className = "mirror-list";
      for (const mirror of mirrors) {
        const item = document.createElement("li");
        const host = document.createElement("span");
        host.className = "mirror-host";
        host.textContent = mirror.label;
        item.appendChild(host);
        list.appendChild(item);
      }

      box.appendChild(list);
      grid.appendChild(box);
      count += 1;
    }

    if (grid.children.length) {
      wrap.appendChild(grid);
      els.gameMirrorSections.appendChild(wrap);
    }
  }

  els.gameMirrorsSection.hidden = count === 0;
}

function renderGameActions() {
  const game = state.game;
  if (!game.item) return;

  const job = jobForUrl(game.url);
  els.gameAddButton.removeAttribute("aria-busy");
  els.gameActionStatus.removeAttribute("data-state");

  if (job) {
    const label = STATUS_LABELS[job.status] || job.status;
    els.gameAddButton.disabled = false;
    els.gameAddButton.textContent = "View in queue";
    els.gameAddButton.dataset.mode = "open";
    els.gameActionStatus.textContent =
      job.status === "completed"
        ? "Downloaded"
        : job.status === "extracting"
          ? "Extracting archive"
          : "In queue \u00b7 " + label;
    els.gameActionStatus.dataset.state = job.status;
    return;
  }

  if (game.adding) {
    els.gameAddButton.disabled = true;
    els.gameAddButton.textContent = "Adding";
    els.gameAddButton.dataset.mode = "add";
    els.gameAddButton.setAttribute("aria-busy", "true");
    els.gameActionStatus.textContent = "Adding to queue\u2026";
    return;
  }

  els.gameAddButton.disabled = false;
  els.gameAddButton.textContent = "Add to queue";
  els.gameAddButton.dataset.mode = "add";
  els.gameActionStatus.textContent = "";
}

function renderGameContent() {
  const game = state.game;
  const item = game.item;
  if (!item) return;

  const details = game.details;
  const image = (details && details.cover) || item.image || "";
  if (image) {
    if (els.gameCover.getAttribute("src") !== image) els.gameCover.src = image;
    els.gameCover.hidden = false;
    els.gameCoverEmpty.hidden = true;
  } else {
    els.gameCover.removeAttribute("src");
    els.gameCover.hidden = true;
    els.gameCoverEmpty.hidden = false;
  }
  els.gameCover.alt = "";

  els.gameDetailTitle.textContent =
    (details && details.title) || item.title || "Game details";
  els.gameDetailMeta.textContent = gameDetailMeta(item, details);
  renderGameLanguages(item);
  renderGameTags(details);

  const developer = (details && details.developer) || "";
  els.gameDetailDeveloper.hidden = !developer;
  els.gameDetailDeveloper.textContent = developer ? "Developer: " + developer : "";

  renderGameDescription(details);
  renderGameMirrors(details);

  if (game.loading) {
    els.gameLoadStatus.textContent = "Loading details\u2026";
  } else {
    els.gameLoadStatus.textContent = "";
  }

  els.gameLoadError.hidden = !game.failed;
  els.gameLoadErrorText.textContent = game.failed
    ? game.error || "Details could not load. Try again."
    : "";

  renderGameActions();
  renderGameFavorite();
}

function clearGameActionError() {
  els.gameActionError.hidden = true;
  els.gameActionError.textContent = "";
}

function showGameActionError(message) {
  els.gameActionError.hidden = false;
  els.gameActionError.textContent = cleanErrorMessage(
    message,
    "Could not add the game."
  );
}

function findGameItem(url) {
  const target = normalizeGameUrl(url);
  for (const item of state.library.items) {
    if (normalizeGameUrl(item.url) === target) return item;
  }
  const sections = (state.home.data && state.home.data.sections) || [];
  for (const section of sections) {
    for (const item of section.items) {
      if (normalizeGameUrl(item.url) === target) return item;
    }
  }
  return null;
}

function itemFromLink(link) {
  const title = link.querySelector(".feature-title, .release-title, .game-title");
  const image = link.querySelector("img");
  return {
    url: link.dataset.url || link.href,
    postId: 0,
    title: title && title.textContent.trim() ? title.textContent.trim() : "Game details",
    image: image ? image.src : "",
    languages: [],
    views: 0,
    updatedAt: "",
    updatedLabel: "",
  };
}

function findGameLink(url) {
  const target = normalizeGameUrl(url);
  const links = document.querySelectorAll(
    ".feature-link[data-url], .release-link[data-url], .game-link[data-url]"
  );
  for (const link of links) {
    if (normalizeGameUrl(link.dataset.url) === target) return link;
  }
  return null;
}

function openGame(item, link) {
  if (!item || !item.url) return;
  const origin =
    state.view === "game" ? state.game.origin || "home" : state.view || "home";
  const ticket = state.game.ticket + 1;

  state.game = {
    item,
    url: item.url,
    origin,
    originEl: link || null,
    scrollTop: els.appMain.scrollTop,
    details: cachedGameDetails(item.url),
    loading: false,
    failed: false,
    adding: false,
    error: "",
    ticket,
  };

  clearGameActionError();
  setGameNote("");
  setView("game", { focus: false });
  renderGameContent();
  els.appMain.scrollTop = 0;
  els.gameBack.focus({ preventScroll: true });

  if (!state.game.details) loadGameDetails(item);
}

function closeGame() {
  const game = state.game;
  if (!game.item) return;

  game.ticket += 1;
  const origin = game.origin === "game" ? "home" : game.origin;
  const originEl =
    game.originEl && game.originEl.isConnected
      ? game.originEl
      : findGameLink(game.url);
  const scrollTop = game.scrollTop;
  const ticket = game.ticket;

  state.game = {
    item: null,
    url: "",
    origin,
    originEl: null,
    scrollTop: 0,
    details: null,
    loading: false,
    failed: false,
    adding: false,
    error: "",
    ticket,
  };

  setView(origin, { focus: false, autoLoad: false });
  els.appMain.scrollTop = scrollTop;
  if (originEl && originEl.isConnected) {
    originEl.focus({ preventScroll: true });
  }
}

async function loadGameDetails(item) {
  const game = state.game;
  if (!game.item) return;
  if (normalizeGameUrl(game.item.url) !== normalizeGameUrl(item.url)) return;

  const ticket = ++game.ticket;
  game.loading = true;
  game.failed = false;
  game.error = "";
  renderGameContent();

  try {
    const details = await api.getGameDetails({
      postId: game.item.postId,
      url: game.url,
    });
    if (state.game !== game || game.ticket !== ticket) return;

    game.details = details;
    game.loading = false;
    game.failed = false;
    storeGameDetails(game.url, details);
    renderGameContent();
  } catch (error) {
    if (state.game !== game || game.ticket !== ticket) return;

    const message = error && error.message ? error.message : "";
    game.loading = false;
    game.failed = true;
    game.error = isNetworkError(message)
      ? "Couldn't load details. Check your connection and try again."
      : cleanErrorMessage(message, "Details could not load. Try again.");
    renderGameContent();
  }
}

async function addGameFromView() {
  const game = state.game;
  if (!game.item || game.adding) return;
  if (jobForUrl(game.url)) {
    renderGameActions();
    return;
  }

  game.adding = true;
  clearGameActionError();
  renderGameActions();

  try {
    await api.addJob(game.url);
    const jobs = await api.getJobs().catch(() => null);
    if (jobs) {
      state.jobs = jobs;
      renderJobs();
    }
  } catch (error) {
    if (state.game === game) {
      showGameActionError(error && error.message ? error.message : "Could not add the game.");
    }
  } finally {
    if (state.game === game) {
      game.adding = false;
      renderGameActions();
    }
  }
}

function clearGameError() {
  els.gameError.hidden = true;
  els.gameError.textContent = "";
}

function showGameError(message) {
  els.gameError.hidden = false;
  els.gameError.textContent = cleanErrorMessage(message, "Something went wrong. Try again.");
}

function setLibraryBusy(busy) {
  els.gameSearchButton.disabled = busy;
  els.gameSort.disabled = busy;
  els.gameMore.disabled = busy;
  els.gameRetry.disabled = busy;
  els.gameGrid.setAttribute("aria-busy", busy ? "true" : "false");
}

function syncAddButtons() {
  for (const button of document.querySelectorAll(".game-add")) {
    const url = button.dataset.url;
    const title = button.dataset.title || "this game";
    if (!url) continue;
    if (state.library.adding.has(url)) {
      button.disabled = true;
      button.textContent = "Adding";
      button.dataset.mode = "add";
      button.setAttribute("aria-label", "Adding " + title + " to the queue");
    } else if (jobForUrl(url)) {
      button.disabled = false;
      button.textContent = "In queue";
      button.dataset.mode = "open";
      button.setAttribute("aria-label", "Show " + title + " in the queue");
    } else {
      button.disabled = false;
      button.textContent = "Add";
      button.dataset.mode = "add";
      button.setAttribute("aria-label", "Add " + title + " to the queue");
    }
  }
  syncFavoriteButtons();
  if (state.view === "game") renderGameFavorite();
}

function createGameCard(item) {
  const node = els.gameTemplate.content.firstElementChild.cloneNode(true);
  node.dataset.url = item.url;
  node.querySelector(".game-title").textContent = item.title;
  node.querySelector(".game-meta").textContent = gameMeta(item);

  const art = node.querySelector(".game-art");
  const img = node.querySelector("img");
  const hasWatchBadge =
    (item.updateAvailable && item.updateReason) || Boolean(item.lastCheckError);
  if (item.image) {
    img.src = item.image;
    img.hidden = false;
  } else {
    img.hidden = true;
    art.hidden = !hasWatchBadge;
  }

  const badges = node.querySelector(".game-badges");
  if (item.languages && item.languages.length) {
    badges.hidden = false;
    badges.textContent = item.languages.join(" \u00b7 ");
  } else {
    badges.hidden = true;
  }

  const updateBadge = node.querySelector(".game-update-badge");
  if (updateBadge) {
    if (item.updateAvailable && item.updateReason) {
      updateBadge.hidden = false;
      updateBadge.dataset.kind = "update";
      updateBadge.textContent = "Update available";
    } else if (item.lastCheckError) {
      updateBadge.hidden = false;
      updateBadge.dataset.kind = "error";
      updateBadge.textContent = "Check failed";
    } else {
      updateBadge.hidden = true;
      updateBadge.removeAttribute("data-kind");
      updateBadge.textContent = "";
    }
  }

  const add = node.querySelector(".game-add");
  add.dataset.url = item.url;
  add.dataset.title = item.title;

  const favorite = node.querySelector(".game-favorite");
  if (favorite) {
    favorite.dataset.url = item.url;
    favorite.dataset.title = item.title;
  }

  const link = node.querySelector(".game-link");
  link.href = item.url;
  link.dataset.url = item.url;
  link.removeAttribute("target");
  link.setAttribute("aria-label", "Open details for " + item.title);

  return node;
}

function renderGameItems(items, append) {
  if (!append) {
    els.gameGrid.textContent = "";
    state.library.items = [];
    state.library.byUrl.clear();
  }

  const fragment = document.createDocumentFragment();
  for (const item of items) {
    if (state.library.byUrl.has(item.url)) continue;
    fragment.appendChild(createGameCard(item));
    state.library.items.push(item);
    state.library.byUrl.set(item.url, item);
  }

  els.gameGrid.appendChild(fragment);
  syncAddButtons();
}

function libraryHasFilters() {
  const library = state.library;
  return library.categories.length > 0 || library.tags.length > 0 || library.minViews > 0;
}

function updateLibraryEmpty() {
  const library = state.library;
  const filters = libraryHasFilters();
  let title = "No games found";
  let body = "The catalog returned no games. Try again.";
  let label = "";
  let action = "none";

  if (library.query && filters) {
    title = "No games match this search and these filters";
    body = "Try a shorter title, or remove a tag or language filter.";
    label = "Clear search and filters";
    action = "both";
  } else if (library.query) {
    title = "No games found";
    body = "Try a shorter title, an RJ code, or a different keyword.";
    label = "Clear search";
    action = "query";
  } else if (filters) {
    title = "No games match these filters";
    body = "Remove a tag or language filter, or widen the view count.";
    label = "Clear filters";
    action = "filters";
  }

  els.gameEmptyTitle.textContent = title;
  els.gameEmptyBody.textContent = body;
  els.gameClear.textContent = label || "Clear search";
  els.gameClear.hidden = action === "none";
  library.emptyAction = action;
}

function renderTagChips() {
  els.tagChips.textContent = "";
  for (const tag of state.library.tags) {
    const chip = document.createElement("span");
    chip.className = "filter-chip";

    const name = document.createElement("span");
    name.className = "filter-chip-name";
    name.textContent = tag.name;
    chip.appendChild(name);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.dataset.removeTag = String(tag.id);
    remove.setAttribute("aria-label", "Remove " + tag.name);
    remove.textContent = "\u00d7";
    chip.appendChild(remove);

    els.tagChips.appendChild(chip);
  }
}

function syncTagMatch() {
  const match = state.library.tagMatch;
  els.tagMatchAll.setAttribute("aria-pressed", match === "all" ? "true" : "false");
  els.tagMatchAny.setAttribute("aria-pressed", match === "any" ? "true" : "false");
}

function renderPopularTags() {
  els.libraryPopularTags.textContent = "";
  for (const tag of TOP_TAGS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "popular-tag";
    button.dataset.tagId = String(tag.id);
    button.dataset.tagName = tag.name;
    button.textContent = tag.name;
    const pressed = state.library.tags.some((entry) => entry.id === tag.id);
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
    els.libraryPopularTags.appendChild(button);
  }
}

function syncFilterControls() {
  const library = state.library;

  for (const button of els.languageFilter.querySelectorAll("[data-category]")) {
    const id = Number(button.dataset.category) || 0;
    const pressed = id ? library.categories.includes(id) : library.categories.length === 0;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
  }

  syncTagMatch();
  renderPopularTags();
  renderTagChips();
  els.viewsFilter.value = String(library.minViews || 0);
  els.filtersClear.hidden = !libraryHasFilters();

  const activeCount =
    library.categories.length + library.tags.length + (library.minViews > 0 ? 1 : 0);
  els.filtersCount.hidden = activeCount === 0;
  els.filtersCount.textContent = String(activeCount);
  els.filtersOpen.setAttribute(
    "aria-label",
    activeCount ? "Filters, " + activeCount + " active" : "Filters"
  );
}

function favoriteItems() {
  return favoriteList().map((entry) => ({
    url: entry.url,
    title: entry.title || "Game",
    image: entry.image || "",
    languages: Array.isArray(entry.languages) ? entry.languages : [],
    postId: entry.postId || 0,
    updatedAt: entry.updatedAt || "",
    updatedLabel: entry.updatedLabel || "",
    views: Number(entry.views) || 0,
    addedAt: Number(entry.addedAt) || 0,
    updateAvailable: Boolean(entry.updateAvailable && entry.updateReason),
    updateReason: entry.updateReason || "",
    latestModifiedAt: entry.latestModifiedAt || "",
    latestSize: entry.latestSize || "",
    lastCheckedAt: Number(entry.lastCheckedAt) || 0,
    lastCheckError: entry.lastCheckError || "",
  }));
}

function favoriteTime(value) {
  const time = Date.parse(String(value || ""));
  return Number.isFinite(time) ? time : 0;
}

function syncLibraryModeUI() {
  const favorites = state.library.mode === "favorites";
  els.viewLibrary.classList.toggle("favorites-mode-active", favorites);
  els.favoritesMode.setAttribute("aria-pressed", favorites ? "true" : "false");
  els.favoritesMode.textContent = favorites ? "All games" : "Favorites";
  els.favoritesWatch.hidden = !favorites;
  els.filtersOpen.hidden = favorites;
  if (favorites) {
    els.viewLibrary.classList.remove("filters-open");
    els.filtersOpen.setAttribute("aria-expanded", "false");
  }
  els.gameQuery.placeholder = favorites
    ? "Search saved titles"
    : "Game title, RJ code, or keywords";
  const newest = els.gameSort.querySelector('option[value="newest"]');
  const popular = els.gameSort.querySelector('option[value="popular7"]');
  if (newest) newest.textContent = favorites ? "Recently saved" : "Newest";
  if (popular) popular.textContent = favorites ? "Most viewed" : "7 Days Popular";
  renderSavedCheckUI();
}

function renderFavoritesMode() {
  const library = state.library;
  const query = els.gameQuery.value.trim();
  const sort = els.gameSort.value;
  library.favoriteQuery = query;
  library.favoriteSort = sort;

  const all = favoriteItems();
  const needle = query.toLowerCase();
  const visible = all.filter((item) => {
    if (!needle) return true;
    return (
      item.title.toLowerCase().includes(needle) ||
      String(item.postId).includes(needle.replace(/^rj/i, ""))
    );
  });

  visible.sort((a, b) => {
    let delta = 0;
    if (sort === "newest") delta = b.addedAt - a.addedAt;
    else if (sort === "views" || sort === "popular7") delta = b.views - a.views;
    else delta = favoriteTime(b.updatedAt) - favoriteTime(a.updatedAt);
    if (delta !== 0) return delta;
    return a.title.localeCompare(b.title);
  });

  library.items = [];
  library.byUrl.clear();
  els.gameGrid.textContent = "";
  library.total = visible.length;
  library.totalPages = 1;
  library.page = 1;
  library.hasMore = false;
  library.loading = false;
  library.failed = false;
  setLibraryBusy(false);
  clearGameError();
  els.gameRetry.hidden = true;
  els.gameMore.hidden = true;
  els.gameStatus.textContent = "";

  renderGameItems(visible, false);

  els.resultCount.textContent = formatCount(visible.length);
  els.resultsCaption.textContent = query
    ? "Saved games \u00b7 Local search"
    : "Saved games \u00b7 Local search and sort";

  const empty = visible.length === 0;
  els.gameEmpty.hidden = !empty;
  if (empty) {
    if (all.length === 0) {
      els.gameEmptyTitle.textContent = "No saved games yet";
      els.gameEmptyBody.textContent =
        "Use Save on a game card or game page to keep it here.";
      els.gameClear.hidden = true;
      library.emptyAction = "none";
    } else {
      els.gameEmptyTitle.textContent = "No saved games match this search";
      els.gameEmptyBody.textContent = "Try a shorter title.";
      els.gameClear.textContent = "Clear search";
      els.gameClear.hidden = false;
      library.emptyAction = "favoriteQuery";
    }
  }
}

function clearCollectionError() {
  els.collectionError.hidden = true;
  els.collectionError.textContent = "";
}

function showCollectionError(message) {
  els.collectionError.hidden = false;
  els.collectionError.textContent = cleanErrorMessage(
    message,
    "Could not update your Library."
  );
}

function clearSavedCheckErrors() {
  els.collectionError.hidden = true;
  els.collectionError.textContent = "";
  els.favoritesWatchError.hidden = true;
  els.favoritesWatchError.textContent = "";
}

function showSavedCheckError(message) {
  const text = cleanErrorMessage(message, "Could not check for changes.");
  els.collectionError.hidden = false;
  els.collectionError.textContent = text;
  els.favoritesWatchError.hidden = false;
  els.favoritesWatchError.textContent = text;
}

function savedCheckFailureCount() {
  const keys = new Set();
  for (const entry of state.collection.items) {
    if (entry && entry.lastCheckError) keys.add(entry.key || linkKey(entry.input));
  }
  for (const favorite of favoriteList()) {
    if (favorite && favorite.lastCheckError) keys.add(linkKey(favorite.url));
  }
  return keys.size;
}

function savedCheckStatusText() {
  const check = state.savedCheck;
  if (check.running) {
    if (!check.total) return "Starting the check...";
    const position = Math.min(check.total, (Number(check.checked) || 0) + 1);
    const parts = ["Checking " + position + " of " + check.total];
    if (check.changed) {
      parts.push(check.changed + (check.changed === 1 ? " update" : " updates"));
    }
    if (check.failed) parts.push(check.failed + " failed");
    return parts.join(" \u00b7 ");
  }

  if (check.started) {
    if (!check.total) return "There were no game pages to check.";
    const parts = ["Checked " + check.total];
    if (check.changed) {
      parts.push(
        check.changed + (check.changed === 1 ? " update found" : " updates found")
      );
    } else {
      parts.push("no updates found");
    }
    if (check.failed) parts.push(check.failed + " failed");
    return parts.join(" \u00b7 ");
  }

  const failures = Math.max(
    savedCheckFailureCount(),
    Number(state.savedCheck.failedTargets) || 0
  );
  if (failures) {
    return (
      failures +
      (failures === 1
        ? " source could not be checked."
        : " sources could not be checked.")
    );
  }
  return "No checks yet.";
}

function renderSavedCheckUI() {
  const running = Boolean(state.savedCheck.running);
  const status = savedCheckStatusText();
  els.collectionStatus.textContent = status;
  els.favoritesWatchStatus.textContent = status;

  for (const button of [els.collectionCheck, els.favoritesCheck]) {
    button.disabled = running;
    button.textContent = running ? "Checking..." : "Check for changes";
  }

  const failures = Math.max(
    savedCheckFailureCount(),
    Number(state.savedCheck.failedTargets) || 0,
    state.savedCheck.started ? Number(state.savedCheck.failed) || 0 : 0
  );
  const showRetry = !running && failures > 0;
  for (const button of [els.collectionRetryFailed, els.favoritesRetryFailed]) {
    button.hidden = !showRetry;
    button.disabled = running;
  }
}

function collectionAvailability(entry) {
  const stateName = entry && entry.availability ? entry.availability.state : "";
  if (stateName === "ready") return { label: "Ready", kind: "ready" };
  if (stateName === "needs-extraction") {
    return { label: "Needs extraction", kind: "pending" };
  }
  return { label: "Files missing", kind: "missing" };
}

function collectionUpdateText(entry) {
  const reason = entry.updateReason;
  if (reason === "modified") {
    const date = formatGameDate(entry.latestModifiedAt);
    return date ? "Game page updated " + date + "." : "The game page was updated.";
  }
  if (reason === "post") return "The game page now points to a different post.";
  if (reason === "size") {
    return entry.latestSize
      ? "Listed size changed to " + entry.latestSize + "."
      : "The listed size changed.";
  }
  if (reason === "title") return "The game title changed on the page.";
  return "The game page changed.";
}

function collectionMetaText(entry) {
  const parts = [];
  const host = entry.host || entry.sourceHost;
  if (host) parts.push(host);
  const sourceLabel = entry.sourceLabel || sourceLabelFor(entry.sourceId);
  if (entry.sourceId && entry.sourceId !== "ryuugames" && sourceLabel) {
    parts.push("via " + sourceLabel);
  }
  const size = entry.sizeText || entry.sourceSize;
  if (size) parts.push(size);
  const downloaded = formatTimestamp(entry.downloadedAt);
  if (downloaded) parts.push("Downloaded " + downloaded);
  if (entry.lastCheckedAt) {
    parts.push("Checked " + formatTimestamp(entry.lastCheckedAt));
  } else if (entry.sourcePage) {
    parts.push("Not checked yet");
  }
  return parts.join(" \u00b7 ");
}

function collectionSummaryText(entries, loaded) {
  if (!loaded) return "Your finished downloads appear here.";
  if (!entries.length) return "No downloaded games yet.";
  const parts = [entries.length + (entries.length === 1 ? " game" : " games")];
  const updates = entries.filter((entry) => entry.updateAvailable).length;
  const needExtract = entries.filter(
    (entry) => entry.availability && entry.availability.state === "needs-extraction"
  ).length;
  const missing = entries.filter(
    (entry) => entry.availability && entry.availability.state === "missing"
  ).length;
  if (updates) parts.push(updates + (updates === 1 ? " update" : " updates"));
  if (needExtract) {
    parts.push(
      needExtract + (needExtract === 1 ? " needs extraction" : " need extraction")
    );
  }
  if (missing) parts.push(missing + " missing");
  return parts.join(" \u00b7 ");
}

function collectionActionButton(label, action, key, ariaLabel, extraClass) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-small" + (extraClass ? " " + extraClass : "");
  button.dataset.collectionAction = action;
  button.dataset.key = key;
  button.textContent = label;
  button.setAttribute("aria-label", ariaLabel || label);
  return button;
}

function createCollectionItem(entry) {
  const key = entry.key || linkKey(entry.input);
  const title = entry.title || "Game";
  const availability = collectionAvailability(entry);

  const item = document.createElement("li");
  item.className = "collection-item";
  item.dataset.key = key;

  const cover = document.createElement("div");
  cover.className = "collection-cover";
  if (entry.cover) {
    const image = document.createElement("img");
    image.src = entry.cover;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.width = 160;
    image.height = 90;
    cover.appendChild(image);
  } else {
    cover.classList.add("is-empty");
    const placeholder = document.createElement("span");
    placeholder.className = "collection-cover-empty";
    placeholder.textContent = "No cover";
    cover.appendChild(placeholder);
  }

  const body = document.createElement("div");
  body.className = "collection-body";

  const top = document.createElement("div");
  top.className = "collection-item-top";
  const heading = document.createElement("h3");
  heading.className = "collection-item-title";
  heading.textContent = title;

  const badges = document.createElement("div");
  badges.className = "collection-badges";

  const availabilityBadge = document.createElement("span");
  availabilityBadge.className = "state-badge";
  availabilityBadge.dataset.state = availability.kind;
  availabilityBadge.textContent = availability.label;
  badges.appendChild(availabilityBadge);

  if (entry.updateAvailable && entry.updateReason) {
    const updateBadge = document.createElement("span");
    updateBadge.className = "state-badge";
    updateBadge.dataset.state = "update";
    updateBadge.textContent = "Update available";
    badges.appendChild(updateBadge);
  }
  top.append(heading, badges);

  const meta = document.createElement("p");
  meta.className = "collection-meta";
  meta.textContent = collectionMetaText(entry);
  body.append(top, meta);

  if (entry.updateAvailable && entry.updateReason) {
    const update = document.createElement("p");
    update.className = "collection-update";
    update.textContent = collectionUpdateText(entry);
    body.appendChild(update);
  }

  if (entry.extractWarning) {
    const warning = document.createElement("p");
    warning.className = "collection-note";
    warning.textContent = entry.extractWarning;
    body.appendChild(warning);
  }

  if (entry.lastCheckError) {
    const error = document.createElement("p");
    error.className = "collection-check-error";
    error.textContent = "Check failed: " + entry.lastCheckError;
    body.appendChild(error);
  }

  const actions = document.createElement("div");
  actions.className = "collection-item-actions";
  if (availability.kind !== "missing") {
    actions.appendChild(
      collectionActionButton(
        "Open folder",
        "folder",
        key,
        "Open folder for " + title
      )
    );
  }
  if (availability.kind === "pending") {
    actions.appendChild(
      collectionActionButton("Extract", "extract", key, "Extract " + title)
    );
  }
  if (entry.sourcePage) {
    actions.appendChild(
      collectionActionButton(
        "Open page",
        "source",
        key,
        "Open game page for " + title
      )
    );
  }
  actions.appendChild(
    collectionActionButton(
      "Remove",
      "remove",
      key,
      "Remove " + title + " from Library",
      "btn-danger"
    )
  );
  body.appendChild(actions);

  item.append(cover, body);
  return item;
}

function renderCollection() {
  const collection = state.collection;
  els.collectionLoad.hidden = !collection.loading;
  els.collectionLoad.textContent = collection.loading ? "Loading your Library..." : "";
  els.collectionSummary.textContent = collectionSummaryText(
    collection.items,
    collection.loaded
  );

  els.collectionList.textContent = "";
  const fragment = document.createDocumentFragment();
  for (const entry of collection.items) {
    fragment.appendChild(createCollectionItem(entry));
  }
  els.collectionList.appendChild(fragment);

  const showEmpty =
    !collection.loading &&
    collection.items.length === 0 &&
    (collection.loaded || collection.failed);
  els.collectionEmpty.hidden = !showEmpty;
  if (showEmpty) {
    if (collection.failed && !collection.loaded) {
      els.collectionEmptyTitle.textContent = "Could not load your Library";
      els.collectionEmptyBody.textContent =
        "Check your connection or try again.";
      els.collectionEmptyAction.textContent = "Try again";
      collection.emptyAction = "retry";
    } else {
      els.collectionEmptyTitle.textContent = "No downloads yet";
      els.collectionEmptyBody.textContent =
        "Finished downloads show up here with their files and update status.";
      els.collectionEmptyAction.textContent = "Browse the catalog";
      collection.emptyAction = "browse";
    }
  }

  renderSavedCheckUI();
}

async function loadCollection() {
  const collection = state.collection;
  const ticket = ++collection.ticket;
  collection.loading = true;
  clearCollectionError();
  renderCollection();

  try {
    const items = await api.getLibrary();
    if (ticket !== collection.ticket) return;
    collection.items = Array.isArray(items) ? items : [];
    collection.loaded = true;
    collection.failed = false;
  } catch (error) {
    if (ticket !== collection.ticket) return;
    collection.failed = true;
    showCollectionError(
      cleanErrorMessage(error && error.message, "Could not load your Library.")
    );
  } finally {
    if (ticket === collection.ticket) {
      collection.loading = false;
      renderCollection();
    }
  }
}

function applySavedUpdatePayload(payload) {
  if (!payload || typeof payload !== "object") return;

  let favoritesChanged = false;
  if (Array.isArray(payload.favorites)) {
    const signature = favoriteWatchSignature(payload.favorites);
    favoritesChanged = signature !== state.library.favoriteSignature;
    state.library.favoriteSignature = signature;
    if (state.settings) {
      state.settings = { ...state.settings, favorites: payload.favorites };
    } else {
      state.settings = { favorites: payload.favorites };
    }
  }

  const check = payload.check;
  if (check && typeof check === "object") {
    const wasRunning = Boolean(state.savedCheck.running);
    if (check.running && !wasRunning) clearSavedCheckErrors();
    state.savedCheck = {
      ...state.savedCheck,
      ...check,
      started: Boolean(
        state.savedCheck.started || check.running || check.total || check.checked
      ),
    };
  }

  renderSavedCheckUI();
  syncFavoriteButtons();
  if (state.view === "game") renderGameFavorite();
  if (
    favoritesChanged &&
    state.library.mode === "favorites" &&
    state.view === "library"
  ) {
    renderFavoritesMode();
  }
  if (state.view === "collection" && !state.savedCheck.running) {
    loadCollection();
  }
}

async function requestSavedCheck(retryFailed) {
  if (state.savedCheck.running) return;
  clearSavedCheckErrors();
  state.savedCheck = {
    ...state.savedCheck,
    running: true,
    total: 0,
    checked: 0,
    changed: 0,
    failed: 0,
    started: true,
  };
  renderSavedCheckUI();

  try {
    const result = await api.checkLibraryUpdates({ retryFailed: Boolean(retryFailed) });
    if (result && typeof result === "object") {
      state.savedCheck = {
        ...state.savedCheck,
        ...result,
        running: false,
        started: true,
      };
    }
    renderSavedCheckUI();
    if (state.view === "collection" && !state.collection.loading) {
      loadCollection();
    }
  } catch (error) {
    state.savedCheck = { ...state.savedCheck, running: false };
    showSavedCheckError(
      cleanErrorMessage(error && error.message, "Could not check for changes.")
    );
    renderSavedCheckUI();
  }
}

async function handleCollectionAction(button) {
  const key = button.dataset.key;
  const action = button.dataset.collectionAction;
  if (!key || !action) return;
  const entry = state.collection.items.find((candidate) => candidate.key === key);
  const title = (entry && entry.title) || "this game";
  clearCollectionError();
  button.disabled = true;

  try {
    if (action === "folder") {
      const opened = await api.openLibraryFolder(key);
      if (!opened) {
        throw new Error("Could not open the folder. The file may have moved.");
      }
    } else if (action === "source") {
      const opened = await api.openLibrarySource(key);
      if (!opened) throw new Error("Could not open the game page.");
    } else if (action === "extract") {
      await api.extractLibraryEntry(key);
      button.textContent = "Queued";
      els.footerStatus.textContent =
        "Added " + title + " to the queue for extraction.";
    } else if (action === "remove") {
      const removed = await api.removeLibraryEntry(key);
      if (!removed) throw new Error("That game is no longer in your Library.");
      els.footerStatus.textContent = "Removed " + title + " from your Library.";
      await loadCollection();
    }
  } catch (error) {
    showCollectionError(
      cleanErrorMessage(error && error.message, "Could not update your Library.")
    );
  } finally {
    if (button.isConnected && button.textContent !== "Queued") {
      button.disabled = false;
    }
  }
}

function enterFavoritesMode() {
  const library = state.library;
  library.mode = "favorites";
  library.ticket += 1;
  els.gameQuery.value = library.favoriteQuery;
  els.gameSort.value = library.favoriteSort;
  syncLibraryModeUI();
  setView("library", { focus: true, autoLoad: false });
  renderFavoritesMode();
}

function exitFavoritesMode() {
  const library = state.library;
  library.mode = "catalog";
  els.gameQuery.value = library.query;
  els.gameSort.value = library.sort;
  syncLibraryModeUI();
  loadLibrary({ reset: true });
}

function openLibrary(patch = {}) {
  const library = state.library;

  library.mode = "catalog";
  if ("query" in patch) library.query = String(patch.query || "");
  if ("sort" in patch) library.sort = String(patch.sort || "updated");
  if ("categories" in patch) {
    library.categories = Array.isArray(patch.categories) ? [...patch.categories] : [];
  }
  if ("tags" in patch) {
    library.tags = Array.isArray(patch.tags)
      ? patch.tags
          .map((tag) => ({ id: Number(tag.id), name: String(tag.name || "") }))
          .filter((tag) => tag.id > 0 && tag.name)
      : [];
  }
  if ("tagMatch" in patch) library.tagMatch = patch.tagMatch === "any" ? "any" : "all";
  if ("minViews" in patch) library.minViews = Math.max(0, Number(patch.minViews) || 0);

  library.page = 0;
  library.totalPages = 0;
  library.total = 0;
  library.hasMore = false;
  library.loaded = false;

  els.gameQuery.value = library.query;
  els.gameSort.value = library.sort;
  syncLibraryModeUI();
  syncFilterControls();
  setView("library", { focus: true, autoLoad: false });
  loadLibrary({ reset: true });
}

const CATEGORY_NAMES = {
  123: "Japanese",
  903: "English",
  22377: "Machine Translation",
};

const SORT_NAMES = {
  updated: "Recently Updated",
  newest: "Newest",
  views: "Most Viewed",
  popular7: "7 Days Popular",
};

function presetList() {
  const list = state.settings && state.settings.filterPresets;
  return Array.isArray(list) ? list : [];
}

function clearPresetError() {
  els.presetError.hidden = true;
  els.presetError.textContent = "";
}

function showPresetError(message) {
  els.presetError.hidden = false;
  els.presetError.textContent = cleanErrorMessage(
    message,
    "Could not save the filter setup."
  );
}

function setPresetStatus(message) {
  els.presetStatus.textContent = message || "";
}

function presetSummary(preset) {
  const parts = [];
  if (preset.query) parts.push('Search "' + preset.query + '"');
  if (Array.isArray(preset.categories) && preset.categories.length) {
    parts.push(
      preset.categories
        .map((id) => CATEGORY_NAMES[id] || "Language " + id)
        .join(" + ")
    );
  }
  if (Array.isArray(preset.tags) && preset.tags.length) {
    const names = preset.tags.map((tag) => tag.name).filter(Boolean);
    if (names.length) {
      parts.push(
        (preset.tagMatch === "any" ? "Any tag: " : "All tags: ") +
          names.slice(0, 3).join(", ") +
          (names.length > 3 ? " +" + (names.length - 3) : "")
      );
    }
  }
  if (Number(preset.minViews) > 0) {
    parts.push(formatCount(Number(preset.minViews)) + "+ views");
  }
  parts.push(SORT_NAMES[preset.sort] || "Recently Updated");
  return parts.join(" \u00b7 ");
}

function renderPresetList() {
  const presets = presetList();
  els.presetList.textContent = "";
  els.presetEmpty.hidden = presets.length > 0;

  for (const preset of presets) {
    const li = document.createElement("li");
    li.className = "preset-item";

    const main = document.createElement("div");
    main.className = "preset-main";

    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "preset-apply";
    apply.dataset.presetId = preset.id;
    apply.setAttribute("aria-label", "Apply saved filter " + preset.name);
    apply.textContent = preset.name;

    const summary = document.createElement("p");
    summary.className = "preset-summary";
    summary.textContent = presetSummary(preset);
    main.append(apply, summary);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-small preset-delete";
    remove.dataset.presetId = preset.id;
    remove.setAttribute("aria-label", "Delete saved filter " + preset.name);
    remove.textContent = "Delete";

    li.append(main, remove);
    els.presetList.appendChild(li);
  }

  els.presetSave.disabled = state.library.presetSaving;
}

async function savePresetFromUI() {
  const library = state.library;
  if (library.mode === "favorites") {
    showPresetError("Return to all games before saving filters.");
    return;
  }
  if (library.presetSaving) return;

  const name = els.presetName.value.trim().slice(0, 60);
  if (!name) {
    showPresetError("Name this filter setup first.");
    els.presetName.focus();
    return;
  }

  const current = presetList();
  const existing = current.find(
    (preset) => String(preset.name).toLowerCase() === name.toLowerCase()
  );
  if (!existing && current.length >= 50) {
    showPresetError("You can keep up to 50 saved filters. Delete one first.");
    return;
  }

  const preset = {
    id: existing ? existing.id : "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name,
    query: library.query,
    sort: library.sort,
    categories: [...library.categories],
    tags: library.tags.map((tag) => ({ id: tag.id, name: tag.name })),
    tagMatch: library.tagMatch,
    minViews: library.minViews,
    createdAt: existing ? existing.createdAt || Date.now() : Date.now(),
  };
  const next = [preset, ...current.filter((entry) => entry.id !== preset.id)];

  library.presetSaving = true;
  els.presetSave.disabled = true;
  clearPresetError();
  setPresetStatus("");
  try {
    state.settings = await api.updateSettings({ filterPresets: next });
    els.presetName.value = "";
    renderPresetList();
    setPresetStatus(existing ? "Updated this saved filter." : "Saved this filter setup.");
  } catch (error) {
    showPresetError(error && error.message);
  } finally {
    library.presetSaving = false;
    els.presetSave.disabled = false;
  }
}

function applyPreset(id) {
  const preset = presetList().find((entry) => entry.id === id);
  if (!preset) {
    renderPresetList();
    return;
  }
  clearPresetError();
  setPresetStatus("");
  openLibrary({
    query: preset.query || "",
    sort: preset.sort || "updated",
    categories: Array.isArray(preset.categories) ? preset.categories : [],
    tags: Array.isArray(preset.tags) ? preset.tags : [],
    tagMatch: preset.tagMatch === "any" ? "any" : "all",
    minViews: Number(preset.minViews) || 0,
  });
}

async function deletePreset(id) {
  if (state.library.presetSaving) return;
  const entry = presetList().find((preset) => preset.id === id);
  if (!entry) return;

  state.library.presetSaving = true;
  els.presetSave.disabled = true;
  clearPresetError();
  setPresetStatus("");
  try {
    const next = presetList().filter((preset) => preset.id !== id);
    state.settings = await api.updateSettings({ filterPresets: next });
    renderPresetList();
    setPresetStatus("Deleted " + entry.name + ".");
  } catch (error) {
    showPresetError(error && error.message);
  } finally {
    state.library.presetSaving = false;
    els.presetSave.disabled = false;
  }
}

function renderQuickPaths() {
  els.quickPaths.textContent = "";
  for (const path of QUICK_PATHS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quick-path";
    button.dataset.category = path.category ? String(path.category) : "";
    button.dataset.sort = path.sort;

    const code = document.createElement("span");
    code.className = "quick-code";
    code.textContent = path.code;

    const name = document.createElement("span");
    name.className = "quick-name";
    name.textContent = path.name;

    button.append(code, name);
    els.quickPaths.appendChild(button);
  }
}

async function loadLibrary({ reset = false, append = false, page } = {}) {
  const library = state.library;
  if (library.mode === "favorites") {
    renderFavoritesMode();
    return;
  }
  const useInput = reset || !append;
  const query = useInput ? els.gameQuery.value.trim() : library.query;
  const sort = useInput ? els.gameSort.value : library.sort;
  const targetPage = append ? Number(page) || library.page + 1 : 1;
  const ticket = ++library.ticket;
  const options = {
    query,
    sort,
    page: targetPage,
    categories: library.categories,
    tags: library.tags.map((tag) => tag.id),
    tagMatch: library.tagMatch,
    minViews: library.minViews,
  };

  library.lastRequest = { ...options, append };
  library.loading = true;
  library.failed = false;
  setLibraryBusy(true);
  clearGameError();
  els.gameRetry.hidden = true;
  els.gameEmpty.hidden = true;

  if (append) {
    els.gameStatus.textContent = "Loading more games\u2026";
  } else {
    els.gameGrid.textContent = "";
    library.items = [];
    library.byUrl.clear();
    els.gameMore.hidden = true;
    els.gameStatus.textContent = query
      ? "Searching for \"" + query + "\"\u2026"
      : "Loading the library\u2026";
  }

  try {
    const result = await api.browseLibrary(options);
    if (ticket !== library.ticket) return;

    library.loaded = true;
    library.failed = false;
    library.query = result.query;
    library.sort = result.sort;
    library.page = result.page;
    library.totalPages = result.totalPages;
    library.total = result.total;
    library.hasMore = result.hasMore;
    library.categories = result.categories;
    library.tagMatch = result.tagMatch;
    library.minViews = result.minViews;

    hideNetNotice();
    renderGameItems(result.items, append);

    const total = library.total || 0;
    els.resultCount.textContent = formatCount(total);
    els.resultsCaption.textContent =
      total > 0
        ? "Page " +
          result.page +
          " of " +
          Math.max(1, result.totalPages) +
          " \u00b7 18 games per page"
        : "";

    const empty = library.items.length === 0;
    const more = Boolean(result.hasMore);
    els.gameEmpty.hidden = !empty || more;
    els.gameMore.hidden = !more;
    syncFilterControls();
    els.gameStatus.textContent = "";

    if (empty && !more) {
      updateLibraryEmpty();
    } else if (empty && more) {
      els.gameStatus.textContent =
        "These results were hidden by your tag blacklist. Load more to keep browsing.";
    }
  } catch (error) {
    if (ticket !== library.ticket) return;
    library.failed = true;
    showNetNotice();
    const message = error && error.message ? error.message : "";
    showGameError(
      isNetworkError(message)
        ? "Couldn't load the library. Check your connection and try again."
        : message || "Could not load the library."
    );
    els.gameRetry.hidden = false;
    els.gameMore.hidden = true;
    els.gameEmpty.hidden = true;
    els.gameStatus.textContent = "";
  } finally {
    if (ticket === library.ticket) {
      library.loading = false;
      setLibraryBusy(false);
    }
  }
}

function clearHomeError() {
  els.homeError.hidden = true;
  els.homeError.textContent = "";
}

function isNetworkError(message) {
  return /curl|schannel|ssl|tls|certificate|enotfound|econn|etimedout|ehostunreach|network|getaddrinfo|timed out|failed to fetch|net::/i.test(
    String(message || "")
  );
}

function showNetNotice() {
  if (state.netNoticeDismissed || els.welcomeDialog.open) return;
  els.netBanner.hidden = false;
}

function hideNetNotice() {
  els.netBanner.hidden = true;
}

function refreshNetNotice() {
  if (state.home.failed || state.library.failed) showNetNotice();
}

function showHomeError(message) {
  els.homeError.hidden = false;
  els.homeError.textContent = cleanErrorMessage(
    message,
    "Recommendations could not load. Try again."
  );
}

function renderHome(data) {
  els.homeSections.textContent = "";

  const pools = data.sections.map((section) => section.items);
  const mosaic = [];
  const seen = new Set();
  for (let index = 0; mosaic.length < 7 && index < 8; index += 1) {
    for (const pool of pools) {
      const item = pool[index];
      if (!item || seen.has(item.url)) continue;
      seen.add(item.url);
      mosaic.push(item);
      if (mosaic.length >= 7) break;
    }
  }

  if (mosaic.length) {
    const list = document.createElement("ul");
    list.className = "home-mosaic";

    for (const item of mosaic) {
      const li = document.createElement("li");
      li.className = "feature-item";

      const link = document.createElement("a");
      link.className = "feature-link";
      link.href = item.url;
      link.dataset.url = item.url;
      link.rel = "noreferrer noopener";
      link.setAttribute("aria-label", "Open details for " + item.title);

      if (item.image) {
        const isLead = mosaic[0] === item;
        const img = document.createElement("img");
        img.src = item.image;
        img.alt = "";
        img.width = 640;
        img.height = 360;
        img.loading = isLead ? "eager" : "lazy";
        if (isLead) img.setAttribute("fetchpriority", "high");
        img.decoding = "async";
        link.appendChild(img);
      }

      const copy = document.createElement("div");
      copy.className = "feature-copy";

      const title = document.createElement("p");
      title.className = "feature-title";
      title.textContent = item.title;

      const metaParts = [];
      const date = gameDate(item);
      if (date) metaParts.push(date);
      if (item.views > 0) metaParts.push(formatCount(item.views) + " views");

      const meta = document.createElement("p");
      meta.className = "feature-meta";
      meta.textContent = metaParts.join(" \u00b7 ");
      if (!meta.textContent) meta.hidden = true;

      copy.append(title, meta);
      link.appendChild(copy);
      li.appendChild(link);
      list.appendChild(li);
    }

    els.homeSections.appendChild(list);
  }

  const sections = data.sections.filter(
    (section) => (section.key === "newEnglish" || section.key === "latest") && section.items.length
  );

  for (const section of sections) {
    const wrap = document.createElement("section");
    wrap.className = "home-section";

    const head = document.createElement("div");
    head.className = "home-section-head";

    const title = document.createElement("h2");
    title.className = "home-section-title";
    title.textContent = section.title;

    const see = document.createElement("button");
    see.type = "button";
    see.className = "home-section-link";
    see.textContent = "See all";
    see.setAttribute("aria-label", "See all " + section.title);
    see.addEventListener("click", () => {
      openLibrary({
        query: "",
        sort: section.sort,
        categories: Array.isArray(section.categories) ? section.categories : [],
        tags: [],
        tagMatch: "all",
        minViews: 0,
      });
    });

    head.append(title, see);

    const grid = document.createElement("div");
    grid.className = "release-grid";

    for (const item of section.items.slice(0, 6)) {
      const row = document.createElement("div");
      row.className = "release-item";

      const link = document.createElement("a");
      link.className = "release-link";
      link.href = item.url;
      link.dataset.url = item.url;
      link.rel = "noreferrer noopener";
      link.setAttribute("aria-label", "Open details for " + item.title);

      if (item.image) {
        const thumb = document.createElement("span");
        thumb.className = "release-thumb";
        const img = document.createElement("img");
        img.src = item.image;
        img.alt = "";
        img.width = 640;
        img.height = 360;
        img.loading = "lazy";
        img.decoding = "async";
        thumb.appendChild(img);
        link.appendChild(thumb);
      }

      const copy = document.createElement("span");
      copy.className = "release-copy";

      const itemTitle = document.createElement("h3");
      itemTitle.className = "release-title";
      itemTitle.textContent = item.title;

      const date = document.createElement("p");
      date.className = "release-date";
      date.textContent = gameDate(item);
      if (!date.textContent) date.hidden = true;

      copy.append(itemTitle, date);
      link.appendChild(copy);

      const add = document.createElement("button");
      add.type = "button";
      add.className = "btn btn-small game-add";
      add.textContent = "Add";
      add.dataset.url = item.url;
      add.dataset.title = item.title;
      add.setAttribute("aria-label", "Add " + item.title + " to the queue");

      row.append(link, add);
      grid.appendChild(row);
    }

    wrap.append(head, grid);
    els.homeSections.appendChild(wrap);
  }

  const hasContent = mosaic.length > 0 || sections.length > 0;
  els.homeSections.hidden = !hasContent;
  els.homeEmpty.hidden = hasContent;
  els.homeTags.hidden = false;

  els.homeTagCloud.textContent = "";
  for (const tag of TOP_TAGS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-cloud-chip";
    button.dataset.tagId = String(tag.id);
    button.dataset.tagName = tag.name;
    button.textContent = tag.name;
    els.homeTagCloud.appendChild(button);
  }

  syncAddButtons();
}

async function loadHome() {
  const home = state.home;
  if (home.loading) return;
  const ticket = ++home.ticket;
  home.loading = true;
  home.failed = false;

  clearHomeError();
  els.homeRetryWrap.hidden = true;
  els.homeEmpty.hidden = true;
  els.homeStatus.textContent = "Loading recommendations\u2026";

  try {
    const data = await api.homeSections();
    if (ticket !== home.ticket) return;
    home.data = data;
    home.loaded = true;
    home.failed = false;
    els.homeStatus.textContent = "";
    hideNetNotice();
    renderHome(data);
  } catch (error) {
    if (ticket !== home.ticket) return;
    home.loaded = false;
    home.failed = true;
    els.homeSections.hidden = true;
    els.homeTags.hidden = true;
    els.homeEmpty.hidden = true;
    els.homeStatus.textContent = "";
    showNetNotice();
    const message = error && error.message ? error.message : "";
    showHomeError(
      isNetworkError(message)
        ? "Couldn't load recommendations. Check your connection and try again."
        : message || "Could not load recommendations."
    );
    els.homeRetryWrap.hidden = false;
  } finally {
    if (ticket === home.ticket) home.loading = false;
  }
}

function clearTagError() {
  els.tagError.hidden = true;
  els.tagError.textContent = "";
}

function showTagError(message) {
  els.tagError.hidden = false;
  els.tagError.textContent = cleanErrorMessage(message, "Tags could not load. Try again.");
}

function countLabel(count) {
  const value = Number(count) || 0;
  return formatCount(value) + " " + (value === 1 ? "game" : "games");
}

function renderTagResults() {
  const search = state.tagsSearch;
  els.tagResults.textContent = "";

  for (const item of search.results) {
    const selected = state.library.tags.some((tag) => tag.id === item.id);
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-result";
    button.dataset.tagId = String(item.id);
    button.setAttribute("aria-pressed", selected ? "true" : "false");

    const name = document.createElement("span");
    name.className = "tag-result-name";
    name.textContent = item.name;

    const meta = document.createElement("span");
    meta.className = "tag-result-meta";
    meta.textContent = (selected ? "Selected \u00b7 " : "") + countLabel(item.count);

    button.append(name, meta);
    button.addEventListener("click", () => toggleLibraryTag(item));
    li.appendChild(button);
    els.tagResults.appendChild(li);
  }
}

async function toggleLibraryTag(item) {
  const library = state.library;
  const index = library.tags.findIndex((tag) => tag.id === item.id);
  let clearFromBlacklist = false;

  if (index >= 0) {
    library.tags.splice(index, 1);
  } else if (library.tags.length >= 20) {
    els.tagStatus.textContent = "You can select up to 20 tags.";
    return;
  } else {
    library.tags.push({ id: item.id, name: item.name });
    clearFromBlacklist = blacklistedTags().some((tag) => tag.id === item.id);
  }

  clearTagError();

  if (clearFromBlacklist) {
    const next = blacklistedTags().filter((tag) => tag.id !== item.id);
    try {
      state.settings = await api.updateSettings({ blacklistedTags: next });
      renderBlacklistChips();
      renderBlacklistResults();
    } catch {
      // A failed blacklist save must not block the include filter.
    }
  }

  syncFilterControls();
  renderTagResults();

  const target =
    els.tagResults.querySelector('[data-tag-id="' + item.id + '"]') ||
    els.libraryPopularTags.querySelector('[data-tag-id="' + item.id + '"]');
  if (target) target.focus();

  loadLibrary({ reset: true });
}

async function loadTagResults(query) {
  const search = state.tagsSearch;
  const ticket = ++search.ticket;
  search.query = query;
  search.loading = true;

  clearTagError();
  els.tagRetry.hidden = true;

  if (!query) {
    search.loading = false;
    search.results = [];
    els.tagResults.textContent = "";
    els.tagStatus.textContent = "";
    els.tagResults.setAttribute("aria-busy", "false");
    return;
  }

  els.tagStatus.textContent = "Searching tags\u2026";
  els.tagResults.setAttribute("aria-busy", "true");

  try {
    const items = await api.searchTags(query);
    if (ticket !== search.ticket) return;
    search.results = items;
    renderTagResults();

    if (!items.length) {
      els.tagStatus.textContent = "No tags match that name.";
    } else {
      els.tagStatus.textContent =
        items.length + (items.length === 1 ? " matching tag" : " matching tags");
    }
  } catch (error) {
    if (ticket !== search.ticket) return;
    search.results = [];
    els.tagResults.textContent = "";
    els.tagStatus.textContent = "";
    showTagError(error && error.message ? error.message : "Could not load tags.");
    els.tagRetry.hidden = false;
  } finally {
    if (ticket === search.ticket) {
      search.loading = false;
      els.tagResults.setAttribute("aria-busy", "false");
    }
  }
}

function blacklistedTags() {
  const list = state.settings && state.settings.blacklistedTags;
  return Array.isArray(list) ? list : [];
}

function clearBlacklistError() {
  els.blacklistError.hidden = true;
  els.blacklistError.textContent = "";
}

function showBlacklistError(message) {
  els.blacklistError.hidden = false;
  els.blacklistError.textContent = cleanErrorMessage(
    message,
    "Tags could not load. Try again."
  );
}

function renderBlacklistChips() {
  els.blacklistChips.textContent = "";
  for (const tag of blacklistedTags()) {
    const chip = document.createElement("span");
    chip.className = "filter-chip is-excluded";

    const name = document.createElement("span");
    name.className = "filter-chip-name";
    name.textContent = tag.name;
    chip.appendChild(name);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.dataset.removeBlacklist = String(tag.id);
    remove.setAttribute("aria-label", "Remove " + tag.name + " from the blacklist");
    remove.textContent = "\u00d7";
    chip.appendChild(remove);

    els.blacklistChips.appendChild(chip);
  }
}

function renderBlacklistResults() {
  const search = state.blacklistSearch;
  els.blacklistResults.textContent = "";

  for (const item of search.results) {
    const blocked = blacklistedTags().some((tag) => tag.id === item.id);
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-result";
    button.dataset.blacklistId = String(item.id);
    button.setAttribute("aria-pressed", blocked ? "true" : "false");

    const name = document.createElement("span");
    name.className = "tag-result-name";
    name.textContent = item.name;

    const meta = document.createElement("span");
    meta.className = "tag-result-meta";
    meta.textContent = (blocked ? "Hidden \u00b7 " : "") + countLabel(item.count);

    button.append(name, meta);
    button.addEventListener("click", () => toggleBlacklistTag(item));
    li.appendChild(button);
    els.blacklistResults.appendChild(li);
  }
}

async function saveBlacklist(next) {
  state.settings = await api.updateSettings({ blacklistedTags: next });
  renderBlacklistChips();
  renderBlacklistResults();

  if (state.view === "library" || state.library.loaded) loadLibrary({ reset: true });
  if (state.home.loaded || state.home.loading) {
    state.home.loaded = false;
    if (state.view === "home") {
      state.home.loading = false;
      state.home.ticket += 1;
      loadHome();
    }
  }
}

async function toggleBlacklistTag(item) {
  const tags = blacklistedTags();
  const exists = tags.some((tag) => tag.id === item.id);
  let next;

  if (exists) {
    next = tags.filter((tag) => tag.id !== item.id);
  } else {
    if (tags.length >= 100) {
      els.blacklistStatus.textContent = "You can blacklist up to 100 tags.";
      return;
    }
    next = tags.concat([{ id: item.id, name: item.name }]);

    const index = state.library.tags.findIndex((tag) => tag.id === item.id);
    if (index >= 0) {
      state.library.tags.splice(index, 1);
      syncFilterControls();
      renderTagResults();
    }
  }

  clearBlacklistError();
  try {
    await saveBlacklist(next);
  } catch (error) {
    showBlacklistError(error && error.message ? error.message : "Could not save the blacklist.");
    return;
  }

  const target = els.blacklistResults.querySelector(
    '[data-blacklist-id="' + item.id + '"]'
  );
  if (target) target.focus();
}

async function loadBlacklistResults(query) {
  const search = state.blacklistSearch;
  const ticket = ++search.ticket;
  search.query = query;
  search.loading = true;

  clearBlacklistError();
  els.blacklistRetry.hidden = true;

  if (!query) {
    search.loading = false;
    search.results = [];
    els.blacklistResults.textContent = "";
    els.blacklistStatus.textContent = "";
    els.blacklistResults.setAttribute("aria-busy", "false");
    return;
  }

  els.blacklistStatus.textContent = "Searching tags\u2026";
  els.blacklistResults.setAttribute("aria-busy", "true");

  try {
    const items = await api.searchTags(query);
    if (ticket !== search.ticket) return;
    search.results = items;
    renderBlacklistResults();

    if (!items.length) {
      els.blacklistStatus.textContent = "No tags match that name.";
    } else {
      els.blacklistStatus.textContent =
        items.length + (items.length === 1 ? " matching tag" : " matching tags");
    }
  } catch (error) {
    if (ticket !== search.ticket) return;
    search.results = [];
    els.blacklistResults.textContent = "";
    els.blacklistStatus.textContent = "";
    showBlacklistError(error && error.message ? error.message : "Could not load tags.");
    els.blacklistRetry.hidden = false;
  } finally {
    if (ticket === search.ticket) {
      search.loading = false;
      els.blacklistResults.setAttribute("aria-busy", "false");
    }
  }
}

function setView(name, { focus = true, autoLoad = true } = {}) {
  if (
    name !== "home" &&
    name !== "queue" &&
    name !== "library" &&
    name !== "collection" &&
    name !== "game"
  ) {
    return;
  }
  state.view = name;

  if (name !== "game") {
    for (const tab of viewTabs) {
      const active = tab.dataset.view === name;
      tab.classList.toggle("is-active", active);
      if (active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
  }

  els.viewHome.hidden = name !== "home";
  els.viewQueue.hidden = name !== "queue";
  els.viewLibrary.hidden = name !== "library";
  els.viewCollection.hidden = name !== "collection";
  els.viewGame.hidden = name !== "game";

  if (name === "game") return;

  if (name === "home") {
    if (autoLoad && !state.home.loaded && !state.home.loading) loadHome();
  } else if (name === "library") {
    els.viewLibrary.classList.remove("filters-open");
    els.filtersOpen.setAttribute("aria-expanded", "false");
    if (state.library.mode === "favorites") {
      syncLibraryModeUI();
      renderFavoritesMode();
    } else if (autoLoad && !state.library.loaded && !state.library.loading) {
      loadLibrary({ reset: true });
    }
    if (focus) els.gameQuery.focus();
  } else if (name === "collection") {
    renderSavedCheckUI();
    if (autoLoad && !state.collection.loaded && !state.collection.loading) {
      loadCollection();
    } else {
      renderCollection();
    }
    if (focus) els.collectionCheck.focus();
  } else if (focus) {
    els.links.focus();
  }
}

async function addLinks(text) {
  const links = parseLinks(text);
  els.addStatus.hidden = true;
  els.addStatus.textContent = "";
  if (!links.length) {
    els.addError.hidden = false;
    els.addError.textContent = "Paste at least one link.";
    return;
  }

  const invalid = links.filter((link) => !isSupportedLink(link));
  if (invalid.length) {
    els.addError.hidden = false;
    els.addError.textContent =
      "Only Ryuugames pages and supported mirror links work here. Remove: " +
      invalid.slice(0, 2).join(", ");
    return;
  }

  els.addError.hidden = true;
  els.addButton.disabled = true;
  try {
    let skipped = 0;
    for (const link of links) {
      const result = await api.addJob(link);
      if (result && result.duplicate) skipped += 1;
    }

    const added = links.length - skipped;
    if (added > 0) els.links.value = "";
    if (skipped > 0) {
      els.addStatus.hidden = false;
      if (added > 0) {
        els.addStatus.textContent =
          "Added " +
          added +
          (added === 1 ? " download" : " downloads") +
          ". Skipped " +
          skipped +
          " already in the queue.";
      } else if (skipped === 1) {
        els.addStatus.textContent = "That link is already in the queue.";
      } else {
        els.addStatus.textContent =
          "All " + skipped + " links are already in the queue.";
      }
    }
    els.links.focus();
  } catch (error) {
    els.addError.hidden = false;
    els.addError.textContent = error && error.message ? error.message : "Could not add the link.";
  } finally {
    els.addButton.disabled = false;
  }
}

function clearSourceFinderError() {
  els.sourceFinderError.hidden = true;
  els.sourceFinderError.textContent = "";
}

function showSourceFinderError(message) {
  els.sourceFinderError.hidden = false;
  els.sourceFinderError.textContent = cleanErrorMessage(
    message,
    "Could not search other sources."
  );
}

function setSourceFinderStatus(message) {
  els.sourceFinderStatus.hidden = !message;
  els.sourceFinderStatus.textContent = message || "";
}

function updateSourceFinderControls() {
  const finder = state.sourceFinder;
  const busy = finder.loading || Boolean(finder.resolvingKey);
  els.sourceFinderSearch.disabled = busy;
  els.sourceFinderSearch.textContent = finder.loading ? "Searching\u2026" : "Search";
}

function finderCandidateKey(candidate) {
  return String(candidate.sourceId || "") + "|" + String(candidate.pageUrl || "");
}

function renderSourceFinderResults() {
  const finder = state.sourceFinder;
  updateSourceFinderControls();
  els.sourceFinderResults.textContent = "";

  if (finder.loading || !finder.searched || finder.searchFailed) return;
  const groups = Array.isArray(finder.results) ? finder.results : [];
  const visible = groups.filter(
    (group) =>
      group && ((Array.isArray(group.candidates) && group.candidates.length) || group.error)
  );
  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "source-finder-empty";
    empty.textContent = "No matching pages were found. Try a shorter title.";
    els.sourceFinderResults.appendChild(empty);
    return;
  }

  for (const group of visible) {
    const candidates = Array.isArray(group.candidates) ? group.candidates : [];
    const label = group.sourceLabel || sourceLabelFor(group.sourceId, group.sourceId || "Source");

    const section = document.createElement("section");
    section.className = "source-finder-group";

    const head = document.createElement("div");
    head.className = "source-finder-group-head";
    const title = document.createElement("h3");
    title.className = "source-finder-group-title";
    title.textContent = label;
    const count = document.createElement("span");
    count.className = "source-finder-group-count";
    count.textContent = group.error
      ? "Search failed"
      : candidates.length + (candidates.length === 1 ? " match" : " matches");
    head.append(title, count);
    section.appendChild(head);

    if (group.error) {
      const note = document.createElement("p");
      note.className = "form-error";
      note.textContent = cleanErrorMessage(group.error, "This source could not be searched.");
      section.appendChild(note);
    }

    if (candidates.length) {
      const list = document.createElement("ul");
      list.className = "source-finder-list";
      for (const candidate of candidates) {
        const key = finderCandidateKey(candidate);
        const checking = finder.resolvingKey === key;
        const item = document.createElement("li");
        item.className = "source-finder-item";

        const copy = document.createElement("div");
        copy.className = "source-finder-item-copy";
        const titleLine = document.createElement("p");
        titleLine.className = "source-finder-item-title";
        titleLine.textContent = candidate.title || "Untitled page";
        const urlLine = document.createElement("p");
        urlLine.className = "source-finder-item-url";
        urlLine.textContent = sourceResultUrl(candidate.pageUrl);
        copy.append(titleLine, urlLine);

        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-small btn-secondary";
        button.dataset.sourceFinderAction = "use";
        button.dataset.sourceId = candidate.sourceId;
        button.dataset.pageUrl = candidate.pageUrl;
        button.disabled = finder.loading || Boolean(finder.resolvingKey);
        button.textContent = checking ? "Checking\u2026" : "Use this source";
        button.setAttribute(
          "aria-label",
          "Use " + label + ": " + (candidate.title || "this page")
        );

        item.append(copy, button);
        list.appendChild(item);
      }
      section.appendChild(list);
    }

    els.sourceFinderResults.appendChild(section);
  }
}

async function runSourceFinderSearch(preferredQuery) {
  const finder = state.sourceFinder;
  const rawQuery = preferredQuery !== undefined ? preferredQuery : els.sourceFinderQuery.value;
  const query = String(rawQuery || "").trim().slice(0, 120);
  els.sourceFinderQuery.value = query;
  clearSourceFinderError();

  if (query.length < 2) {
    finder.ticket += 1;
    finder.loading = false;
    finder.searched = false;
    finder.searchFailed = false;
    finder.results = [];
    finder.query = "";
    setSourceFinderStatus("");
    renderSourceFinderResults();
    showSourceFinderError("Enter at least two characters of the game title.");
    els.sourceFinderQuery.focus();
    return;
  }

  const ticket = ++finder.ticket;
  finder.loading = true;
  finder.resolvingKey = "";
  finder.searched = true;
  finder.searchFailed = false;
  finder.results = [];
  setSourceFinderStatus("Searching other sources\u2026");
  renderSourceFinderResults();

  try {
    const result = await api.searchSources(query);
    if (ticket !== finder.ticket) return;
    finder.results = Array.isArray(result && result.results) ? result.results : [];
    finder.query = query;
    setSourceFinderStatus("");
  } catch (error) {
    if (ticket !== finder.ticket) return;
    finder.query = "";
    finder.results = [];
    finder.searchFailed = true;
    setSourceFinderStatus("");
    showSourceFinderError(
      cleanErrorMessage(error && error.message, "Could not search other sources.")
    );
  } finally {
    if (ticket === finder.ticket) {
      finder.loading = false;
      renderSourceFinderResults();
    }
  }
}

function openSourceFinder(prefill = "") {
  let input = String(prefill || "").trim();
  if (!isRyuugamesPageUrl(input)) {
    input = parseLinks(els.links.value).find(isRyuugamesPageUrl) || "";
  }
  if (!input) {
    els.addError.hidden = false;
    els.addError.textContent =
      "Paste a Ryuugames game page first, then use Find another source.";
    els.links.focus();
    return;
  }

  const job = jobForUrl(input);
  const title = (job && job.title ? String(job.title) : "") || titleQueryFromUrl(input);
  const finder = state.sourceFinder;
  finder.input = input;
  finder.title = title;
  finder.query = "";
  finder.results = [];
  finder.loading = false;
  finder.resolvingKey = "";
  finder.searched = false;
  finder.searchFailed = false;
  finder.ticket += 1;

  els.sourceFinderGame.textContent = title
    ? "Finding another page for \u201c" + title + "\u201d."
    : "Search by title or a shorter part of it.";
  els.sourceFinderQuery.value = title;
  els.addError.hidden = true;
  clearSourceFinderError();
  setSourceFinderStatus("");
  renderSourceFinderResults();
  if (!els.sourceFinderDialog.open) els.sourceFinderDialog.showModal();
  els.sourceFinderQuery.focus();
  els.sourceFinderQuery.select();
  if (title.length >= 2) runSourceFinderSearch();
}

function closeSourceFinder() {
  if (els.sourceFinderDialog.open) els.sourceFinderDialog.close();
}

function findSourceFinderCandidate(sourceId, pageUrl) {
  for (const group of state.sourceFinder.results) {
    for (const candidate of group.candidates || []) {
      if (candidate.sourceId === sourceId && candidate.pageUrl === pageUrl) return candidate;
    }
  }
  return null;
}

async function useSourceFinderCandidate(candidate) {
  const finder = state.sourceFinder;
  if (!candidate || finder.loading || finder.resolvingKey) return;
  const input = finder.input;
  if (!isRyuugamesPageUrl(input)) {
    showSourceFinderError("Open the finder from a Ryuugames game page.");
    return;
  }

  const ticket = finder.ticket;
  const key = finderCandidateKey(candidate);
  const fallbackLabel = candidate.sourceLabel || sourceLabelFor(candidate.sourceId, "this source");
  finder.resolvingKey = key;
  clearSourceFinderError();
  setSourceFinderStatus("Checking " + fallbackLabel + " for download links\u2026");
  renderSourceFinderResults();

  try {
    const resolved = await api.resolveSource(candidate.sourceId, {
      pageUrl: candidate.pageUrl,
      title: candidate.title || finder.title || "",
    });
    if (ticket !== finder.ticket) return;
    if (!resolved || !(Number(resolved.mirrorCount) > 0)) {
      throw new Error("That page has no supported download links.");
    }

    const label =
      resolved.sourceLabel || sourceLabelFor(resolved.sourceId) || fallbackLabel;
    const title = resolved.title || candidate.title || finder.title || "the game";
    setSourceFinderStatus("Adding " + title + " from " + label + "\u2026");
    const result = await api.addJob(input, {
      preferredSourceId: resolved.sourceId,
      preferredSourceUrl: resolved.pageUrl,
      preferredSourceTitle: title,
    });
    if (ticket !== finder.ticket) return;
    if (result && result.duplicate && !result.applied) {
      throw new Error(
        "That game is already in the queue. Remove it or finish its extraction to use another source."
      );
    }

    finder.resolvingKey = "";
    const jobs = await api.getJobs().catch(() => null);
    if (ticket !== finder.ticket) return;
    if (jobs) {
      state.jobs = jobs;
      renderJobs();
      syncAddButtons();
    }
    if (els.links.value.trim() === input) els.links.value = "";
    setSourceFinderStatus("");
    els.footerStatus.textContent =
      result && result.applied
        ? "Using " + label + " for " + title + "."
        : "Added " + title + " with " + label + " first.";
    els.sourceFinderDialog.close();
    setView("queue");
  } catch (error) {
    if (ticket !== finder.ticket) return;
    finder.resolvingKey = "";
    setSourceFinderStatus("");
    showSourceFinderError(cleanErrorMessage(error && error.message, "Could not use this source."));
    renderSourceFinderResults();
  }
}

let fallbackSettingsBusy = false;

function clearFallbackSettingsError() {
  els.fallbackSettingsError.hidden = true;
  els.fallbackSettingsError.textContent = "";
}

function showFallbackSettingsError(message) {
  els.fallbackSettingsError.hidden = false;
  els.fallbackSettingsError.textContent = cleanErrorMessage(
    message,
    "Could not save the source order."
  );
}

function fallbackSourceEntries() {
  const raw = state.settings && state.settings.fallbackSources;
  const entries = [];
  const seen = new Set();
  if (Array.isArray(raw)) {
    for (const value of raw) {
      const id = typeof value === "string" ? value : value && value.id;
      const meta = SOURCE_OPTIONS.find((source) => source.id === id);
      if (!meta || seen.has(id)) continue;
      seen.add(id);
      entries.push({
        id,
        enabled: typeof value === "string" ? true : value.enabled !== false,
      });
    }
  }
  for (const source of SOURCE_OPTIONS) {
    if (!seen.has(source.id)) entries.push({ id: source.id, enabled: false });
  }
  return entries;
}

function renderFallbackSources() {
  clearFallbackSettingsError();
  els.fallbackSources.textContent = "";
  for (const entry of fallbackSourceEntries()) {
    const meta = SOURCE_OPTIONS.find((source) => source.id === entry.id);
    if (!meta) continue;

    const li = document.createElement("li");
    li.className = "source-row";
    li.classList.toggle("is-off", !entry.enabled);

    const label = document.createElement("label");
    label.className = "source-check";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = entry.enabled;
    checkbox.disabled = fallbackSettingsBusy;
    checkbox.setAttribute("aria-label", "Use " + meta.label + " for fallback");
    checkbox.addEventListener("change", () => {
      const next = fallbackSourceEntries().map((item) =>
        item.id === entry.id ? { ...item, enabled: checkbox.checked } : item
      );
      saveFallbackSources(next);
    });
    const copy = document.createElement("span");
    copy.className = "source-copy";
    const name = document.createElement("span");
    name.className = "source-name";
    name.textContent = meta.label;
    const domain = document.createElement("span");
    domain.className = "source-domain";
    domain.textContent = meta.domain;
    copy.append(name, domain);
    label.append(checkbox, copy);

    const actions = document.createElement("div");
    actions.className = "source-order-actions";
    const up = document.createElement("button");
    up.type = "button";
    up.className = "btn btn-small";
    up.textContent = "Up";
    up.disabled = fallbackSettingsBusy || entry.id === fallbackSourceEntries()[0].id;
    up.setAttribute("aria-label", "Move " + meta.label + " up");
    up.addEventListener("click", () => moveFallbackSource(entry.id, -1));
    const down = document.createElement("button");
    down.type = "button";
    down.className = "btn btn-small";
    down.textContent = "Down";
    const order = fallbackSourceEntries();
    down.disabled =
      fallbackSettingsBusy || entry.id === order[order.length - 1].id;
    down.setAttribute("aria-label", "Move " + meta.label + " down");
    down.addEventListener("click", () => moveFallbackSource(entry.id, 1));
    actions.append(up, down);

    li.append(label, actions);
    els.fallbackSources.appendChild(li);
  }
}

async function saveFallbackSources(next) {
  if (fallbackSettingsBusy) return;
  fallbackSettingsBusy = true;
  let failure = "";
  for (const control of els.fallbackSources.querySelectorAll("input, button")) {
    control.disabled = true;
  }
  try {
    state.settings = await api.updateSettings({
      fallbackSources: next.map(({ id, enabled }) => ({ id, enabled })),
    });
  } catch (error) {
    failure = cleanErrorMessage(error && error.message, "Could not save the source order.");
  } finally {
    fallbackSettingsBusy = false;
    renderFallbackSources();
    if (failure) showFallbackSettingsError(failure);
  }
}

function moveFallbackSource(id, direction) {
  if (fallbackSettingsBusy) return;
  const order = fallbackSourceEntries();
  const index = order.findIndex((entry) => entry.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return;
  [order[index], order[target]] = [order[target], order[index]];
  saveFallbackSources(order);
}

function renderPriority() {
  const priority = (state.settings && state.settings.hostPriority) || HOST_ORDER_FALLBACK;
  els.priorityList.textContent = "";
  priority.forEach((name, index) => {
    const li = document.createElement("li");
    const label = document.createElement("span");
    label.className = "priority-name";
    label.textContent = name;

    const actions = document.createElement("div");
    actions.className = "priority-actions";

    const up = document.createElement("button");
    up.type = "button";
    up.className = "btn btn-small";
    up.textContent = "Up";
    up.setAttribute("aria-label", "Move " + name + " up");
    up.disabled = index === 0;
    up.addEventListener("click", () => movePriority(index, -1));

    const down = document.createElement("button");
    down.type = "button";
    down.className = "btn btn-small";
    down.textContent = "Down";
    down.setAttribute("aria-label", "Move " + name + " down");
    down.disabled = index === priority.length - 1;
    down.addEventListener("click", () => movePriority(index, 1));

    actions.append(up, down);
    li.append(label, actions);
    els.priorityList.appendChild(li);
  });
}

async function movePriority(index, direction) {
  const priority = [...((state.settings && state.settings.hostPriority) || HOST_ORDER_FALLBACK)];
  const target = index + direction;
  if (target < 0 || target >= priority.length) return;
  [priority[index], priority[target]] = [priority[target], priority[index]];
  state.settings = await api.updateSettings({ hostPriority: priority });
  renderPriority();
}

function applyTheme(value) {
  const theme = value === "dark" ? "dark" : "light";
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  els.themeToggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  try {
    localStorage.setItem("ryuudm-theme", theme);
  } catch {}
}

async function toggleTheme() {
  const previous = state.theme;
  const next = previous === "dark" ? "light" : "dark";
  applyTheme(next);

  try {
    state.settings = await api.updateSettings({ theme: next });
  } catch (error) {
    applyTheme(previous);
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      "Could not save the theme."
    );
  }
}

function isProxyAddress(value) {
  try {
    const url = new URL(String(value || "").trim());
    return ["http:", "socks5:", "socks5h:"].includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function clearNetworkError() {
  els.networkError.hidden = true;
  els.networkError.textContent = "";
}

function showNetworkError(message) {
  els.networkError.hidden = false;
  els.networkError.textContent = cleanErrorMessage(
    message,
    "Could not save the network settings."
  );
}

function setNetworkTestStatus(text, state) {
  els.networkTestStatus.textContent = text || "";
  if (state) els.networkTestStatus.dataset.state = state;
  else els.networkTestStatus.removeAttribute("data-state");
}

function networkFromUI() {
  const current = (state.settings && state.settings.network) || {};
  return {
    mode: els.networkMode.value,
    customProxyUrl: els.customProxyUrl.value.trim(),
    dohProvider: current.dohProvider || "https://1.1.1.1/dns-query",
    proxyDownloads: els.proxyDownloads.checked,
  };
}

function updateNetworkUI() {
  const mode = els.networkMode.value;
  els.networkModeHelp.textContent = NETWORK_MODE_HELP[mode] || NETWORK_MODE_HELP.direct;
  els.customProxyField.hidden = mode !== "custom-proxy";
  els.proxyDownloads.disabled = mode === "direct";
}

function renderNetworkSettings() {
  const network = (state.settings && state.settings.network) || {};
  els.networkMode.value = ["direct", "builtin-bypass", "custom-proxy"].includes(
    network.mode
  )
    ? network.mode
    : "builtin-bypass";
  els.customProxyUrl.value = network.customProxyUrl || "";
  els.proxyDownloads.checked = Boolean(network.proxyDownloads);
  updateNetworkUI();
  clearNetworkError();
  setNetworkTestStatus("");
}

async function saveNetworkFromUI() {
  const network = networkFromUI();
  if (network.mode === "custom-proxy" && !isProxyAddress(network.customProxyUrl)) {
    showNetworkError("Enter an http:// or socks5h:// proxy address.");
    return false;
  }

  clearNetworkError();
  setNetworkTestStatus("");

  try {
    state.settings = await api.updateSettings({ network });
    renderNetworkSettings();
    return true;
  } catch (error) {
    showNetworkError(
      error && error.message ? error.message : "Could not save the network settings."
    );
    return false;
  }
}

async function testNetworkConnection() {
  if (els.networkTest.disabled) return;
  els.networkTest.disabled = true;

  const saved = await saveNetworkFromUI();
  if (!saved) {
    els.networkTest.disabled = false;
    return;
  }

  setNetworkTestStatus("Testing connection\u2026", "busy");
  try {
    const result = await api.testNetwork();
    if (result && result.ok) {
      setNetworkTestStatus("Reachable in " + result.latency + " ms.", "ok");
    } else {
      setNetworkTestStatus(
        "Test failed: " + ((result && result.error) || "Connection failed."),
        "error"
      );
    }
  } catch (error) {
    setNetworkTestStatus(
      "Test failed: " +
        cleanErrorMessage(error && error.message, "Connection failed."),
      "error"
    );
  } finally {
    els.networkTest.disabled = false;
  }
}

function clearDownloadSettingsError() {
  els.downloadSettingsError.hidden = true;
  els.downloadSettingsError.textContent = "";
}

function showDownloadSettingsError(message) {
  els.downloadSettingsError.hidden = false;
  els.downloadSettingsError.textContent = cleanErrorMessage(
    message,
    "Could not save the download settings."
  );
}

function updateDownloadSettingsUI() {
  els.keepArchives.disabled = !els.autoExtract.checked;
}

function renderDownloadSettings() {
  const settings = state.settings || {};
  const concurrency = Math.max(1, Math.min(5, Number(settings.downloadConcurrency) || 2));
  els.downloadConcurrency.value = String(concurrency);
  els.autoExtract.checked = settings.autoExtract !== false;
  els.keepArchives.checked = Boolean(settings.keepArchives);
  updateDownloadSettingsUI();
  clearDownloadSettingsError();
}

async function saveDownloadSettingsFromUI() {
  const patch = {
    downloadConcurrency: Math.max(1, Math.min(5, Number(els.downloadConcurrency.value) || 2)),
    autoExtract: els.autoExtract.checked,
    keepArchives: els.keepArchives.checked,
  };
  clearDownloadSettingsError();
  updateDownloadSettingsUI();
  try {
    state.settings = await api.updateSettings(patch);
  } catch (error) {
    renderDownloadSettings();
    showDownloadSettingsError(error && error.message);
  }
}

async function loadSettings() {
  state.settings = await api.getSettings();
  state.library.favoriteSignature = favoriteWatchSignature(state.settings.favorites);
  applyTheme(state.settings.theme);
  els.downloadDir.value = state.settings.downloadDir || "";
  renderDownloadSettings();
  renderFallbackSources();
  renderNetworkSettings();
  renderPriority();
  renderBlacklistChips();
  renderBlacklistResults();
  renderPresetList();
  syncLibraryModeUI();
  renderUpdateUI();
}

async function openSettings() {
  await loadSettings();
  els.settingsDialog.showModal();
}

function clearWelcomeError() {
  els.welcomeError.hidden = true;
  els.welcomeError.textContent = "";
}

function showWelcomeError(message) {
  els.welcomeError.hidden = false;
  els.welcomeError.textContent = cleanErrorMessage(
    message,
    "Could not finish setup."
  );
}

function updateWelcomeDownloadUI() {
  els.welcomeKeepArchives.disabled = !els.welcomeAutoExtract.checked;
}

function updateWelcomeNetworkUI() {
  const mode = els.welcomeNetworkMode.value;
  els.welcomeNetworkHelp.textContent = NETWORK_MODE_HELP[mode] || NETWORK_MODE_HELP.direct;
  els.welcomeProxyField.hidden = mode !== "custom-proxy";
  els.welcomeProxyDownloads.disabled = mode === "direct";
}

async function openWelcome() {
  const settings = state.settings || {};
  els.welcomeDir.value = settings.downloadDir || "";
  els.welcomeConcurrency.value = String(
    Math.max(1, Math.min(5, Number(settings.downloadConcurrency) || 2))
  );
  els.welcomeAutoExtract.checked = settings.autoExtract !== false;
  els.welcomeKeepArchives.checked = Boolean(settings.keepArchives);
  updateWelcomeDownloadUI();
  els.welcomeTheme.value = settings.theme === "dark" ? "dark" : "light";

  const network = settings.network || {};
  els.welcomeNetworkMode.value = ["direct", "builtin-bypass", "custom-proxy"].includes(
    network.mode
  )
    ? network.mode
    : "builtin-bypass";
  els.welcomeProxyUrl.value = network.customProxyUrl || "";
  els.welcomeProxyDownloads.checked = Boolean(network.proxyDownloads);
  updateWelcomeNetworkUI();
  clearWelcomeError();
  hideNetNotice();
  els.welcomeDialog.showModal();
}

async function markWelcomeSeen() {
  if (!state.settings || state.settings.hasSeenWelcome) return;
  try {
    state.settings = await api.updateSettings({ hasSeenWelcome: true });
  } catch (error) {
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      "Could not save settings."
    );
  }
}

async function finishWelcome() {
  if (els.welcomeStart.disabled) return;
  clearWelcomeError();

  const mode = els.welcomeNetworkMode.value;
  const proxyUrl = els.welcomeProxyUrl.value.trim();
  if (mode === "custom-proxy" && !isProxyAddress(proxyUrl)) {
    showWelcomeError("Enter an http:// or socks5h:// proxy address.");
    els.welcomeProxyUrl.focus();
    return;
  }

  const currentNetwork = (state.settings && state.settings.network) || {};
  const patch = {
    hasSeenWelcome: true,
    downloadConcurrency: Math.max(1, Math.min(5, Number(els.welcomeConcurrency.value) || 2)),
    autoExtract: els.welcomeAutoExtract.checked,
    keepArchives: els.welcomeKeepArchives.checked,
    theme: els.welcomeTheme.value === "dark" ? "dark" : "light",
    network: {
      mode,
      customProxyUrl: proxyUrl,
      dohProvider: currentNetwork.dohProvider || "https://1.1.1.1/dns-query",
      proxyDownloads: els.welcomeProxyDownloads.checked,
    },
  };
  const dir = els.welcomeDir.value.trim();
  if (dir) patch.downloadDir = dir;

  els.welcomeStart.disabled = true;
  els.welcomeStart.textContent = "Saving\u2026";
  try {
    state.settings = await api.updateSettings(patch);
    applyTheme(state.settings.theme);
    renderDownloadSettings();
    renderNetworkSettings();
    els.welcomeDialog.close();
    els.footerStatus.textContent = "Setup saved. Ready when you are.";
  } catch (error) {
    showWelcomeError(error && error.message);
  } finally {
    els.welcomeStart.disabled = false;
    els.welcomeStart.textContent = "Start browsing";
  }
}

const ACTIVE_JOB_STATUSES = new Set([
  "pending",
  "resolving",
  "verifying",
  "downloading",
  "extracting",
]);

let guideReturnFocus = null;

function updateProgressPercent(update) {
  const percent = Number(update && update.percent);
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(100, Math.round(percent)));
}

function updateStatusMessage(update) {
  const version = update.availableVersion || "";
  switch (update.status) {
    case "unsupported":
      return "In-app updates work in installed and portable builds.";
    case "checking":
      return "Checking for updates\u2026";
    case "up-to-date":
      return "You have the latest version.";
    case "available":
      return update.mode === "portable"
        ? "RyuuDM v" + version + " is available. Open the release page to download the portable build."
        : "RyuuDM v" + version + " is available.";
    case "downloading":
      return "Downloading RyuuDM v" + version + "\u2026";
    case "ready":
      return "RyuuDM v" + version + " is ready to install.";
    case "error":
      return update.message || "Could not check for updates. Check your connection and try again.";
    default:
      return "Not checked yet.";
  }
}

function updatePrimaryAction(update) {
  if (!update) return null;
  if (update.status === "available" && update.availableVersion) {
    return update.mode === "portable"
      ? { action: "open-release", label: "Open release page" }
      : { action: "download", label: "Download update" };
  }
  if (update.status === "ready" && update.availableVersion) {
    return { action: "install", label: "Restart and update" };
  }
  if (
    update.status === "error" &&
    update.errorStage === "download" &&
    update.availableVersion
  ) {
    return { action: "download", label: "Try download again" };
  }
  return null;
}

function renderUpdateUI() {
  const update =
    state.update || {
      status: "idle",
      mode: "dev",
      currentVersion: state.appVersion,
      availableVersion: "",
      releaseNotes: "",
      percent: 0,
      errorStage: "",
      message: "",
    };
  const version = state.appVersion || update.currentVersion || "";
  const percent = updateProgressPercent(update);
  const busy = ["checking", "downloading", "ready", "available"].includes(update.status);
  const dev = update.mode === "dev";
  const primary = updatePrimaryAction(update);

  if (els.autoCheckUpdates) {
    els.autoCheckUpdates.checked = !state.settings || state.settings.autoCheckUpdates !== false;
    els.autoCheckUpdates.disabled = dev;
  }
  els.updateCurrentVersion.textContent = "Current version: v" + version;
  els.updateCheckNow.disabled = dev || busy;
  els.updateCheckNow.textContent =
    update.status === "checking" ? "Checking\u2026" : "Check for updates";
  els.updateSettingsStatus.textContent = updateStatusMessage(update);
  els.updateSettingsStatus.dataset.state =
    update.status === "error" ? "error" : update.status === "up-to-date" ? "ok" : "";

  const downloading = update.status === "downloading";
  els.updateSettingsProgress.hidden = !downloading;
  els.updateSettingsProgress.value = percent;

  const hasNotes =
    (update.status === "available" || update.status === "ready") && update.releaseNotes;
  els.updateReleaseNotes.hidden = !hasNotes;
  els.updateReleaseNotes.textContent = hasNotes ? update.releaseNotes : "";

  els.updateSettingsActions.hidden = !primary;
  if (primary) {
    els.updateSettingsPrimary.textContent = primary.label;
    els.updateSettingsPrimary.dataset.updateAction = primary.action;
  } else {
    els.updateSettingsPrimary.removeAttribute("data-update-action");
  }

  const isDownloadError =
    update.status === "error" &&
    update.errorStage === "download" &&
    Boolean(update.availableVersion);
  const dismissed =
    state.updateDismissedVersion &&
    state.updateDismissedVersion === update.availableVersion;
  const showBanner =
    ["available", "downloading", "ready"].includes(update.status) || isDownloadError;
  if (!showBanner || (dismissed && update.status !== "downloading")) {
    els.updateBanner.hidden = true;
    return;
  }

  els.updateBanner.hidden = false;
  if (update.status === "downloading") {
    els.updateBannerTitle.textContent = "Downloading update";
    els.updateBannerText.textContent =
      "RyuuDM v" + update.availableVersion + " is downloading. You can keep using the app.";
  } else if (update.status === "ready") {
    els.updateBannerTitle.textContent = "Update ready";
    els.updateBannerText.textContent =
      "Restart RyuuDM to finish updating to v" +
      update.availableVersion +
      ". Your queue and settings are saved.";
  } else if (isDownloadError) {
    els.updateBannerTitle.textContent = "Update download failed";
    els.updateBannerText.textContent =
      update.message || "The update could not be downloaded.";
  } else {
    els.updateBannerTitle.textContent = "Update available";
    els.updateBannerText.textContent =
      update.mode === "portable"
        ? "RyuuDM v" +
          update.availableVersion +
          " is available. Download the portable build from the release page."
        : "RyuuDM v" + update.availableVersion + " is available.";
  }

  els.updateBannerProgress.hidden = !downloading;
  els.updateBannerProgress.value = percent;
  els.updateBannerActions.hidden = downloading;
  if (!downloading) {
    els.updateBannerPrimary.textContent = primary ? primary.label : "";
    if (primary) els.updateBannerPrimary.dataset.updateAction = primary.action;
    else els.updateBannerPrimary.removeAttribute("data-update-action");
  } else {
    els.updateBannerPrimary.removeAttribute("data-update-action");
  }
}

async function runUpdateAction(action) {
  if (!action) return;
  if (action === "download") {
    state.updateDismissedVersion = "";
    try {
      state.update = await api.downloadUpdate();
      renderUpdateUI();
    } catch (error) {
      els.footerStatus.textContent = cleanErrorMessage(
        error && error.message,
        "Could not start the update download."
      );
    }
    return;
  }
  if (action === "open-release") {
    await openUpdateReleasePage();
    return;
  }
  if (action === "install") {
    await installUpdateFromUI();
  }
}

async function openUpdateReleasePage() {
  try {
    await api.openUpdateRelease();
    if (state.update && state.update.availableVersion) {
      state.updateDismissedVersion = state.update.availableVersion;
    }
    renderUpdateUI();
  } catch (error) {
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      "Could not open the release page."
    );
  }
}

async function checkForUpdatesFromUI() {
  state.updateDismissedVersion = "";
  try {
    state.update = await api.checkForUpdates();
    renderUpdateUI();
  } catch (error) {
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      "Could not check for updates."
    );
  }
}

async function installUpdateFromUI() {
  if (!state.update || state.update.status !== "ready") return;
  const active = state.jobs.filter((job) => ACTIVE_JOB_STATUSES.has(job.status)).length;
  if (active > 0) {
    const label =
      active === 1
        ? "1 active queue item will be interrupted."
        : active + " active queue items will be interrupted.";
    const proceed = window.confirm(
      "RyuuDM will restart to install the update. " +
        label +
        "\n\nThe queue is saved and resumes next launch. Restart and update now?"
    );
    if (!proceed) return;
  }
  try {
    const started = await api.installUpdate();
    if (!started) {
      els.footerStatus.textContent =
        "Could not start the update. Try again or open the release page.";
    }
  } catch (error) {
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      "Could not start the update."
    );
  }
}

function showGuideTopic(topic, options = {}) {
  const section =
    guideSections.find((entry) => entry.dataset.guideSection === topic) || guideSections[0];
  if (!section) return;
  const active = section.dataset.guideSection;
  for (const entry of guideSections) entry.hidden = entry !== section;
  for (const button of guideNavButtons) {
    const selected = button.dataset.guideNav === active;
    button.classList.toggle("is-active", selected);
    if (selected) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  els.guideSelect.value = active;
  els.guideContent.scrollTop = 0;
  if (options.focus) section.focus({ preventScroll: true });
}

function openGuide(topic = "start", returnFocus = null) {
  const fallback =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  guideReturnFocus = returnFocus || fallback;
  if (!els.guideDialog.open) els.guideDialog.showModal();
  showGuideTopic(topic, { focus: true });
}

els.addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addLinks(els.links.value);
});

els.sourceFinderOpen.addEventListener("click", () => openSourceFinder());
els.sourceFinderClose.addEventListener("click", closeSourceFinder);
els.sourceFinderForm.addEventListener("submit", (event) => {
  event.preventDefault();
  runSourceFinderSearch();
});
els.sourceFinderResults.addEventListener("click", (event) => {
  const button = event.target.closest('button[data-source-finder-action="use"]');
  if (!button || button.disabled) return;
  const candidate = findSourceFinderCandidate(button.dataset.sourceId, button.dataset.pageUrl);
  if (candidate) useSourceFinderCandidate(candidate);
});
els.sourceFinderDialog.addEventListener("click", (event) => {
  if (event.target === els.sourceFinderDialog) closeSourceFinder();
});
els.sourceFinderDialog.addEventListener("close", () => {
  const finder = state.sourceFinder;
  finder.ticket += 1;
  finder.loading = false;
  finder.resolvingKey = "";
  setSourceFinderStatus("");
  updateSourceFinderControls();
});

els.jobList.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const item = button.closest(".job");
  if (!item) return;
  const id = item.dataset.id;
  const action = button.dataset.action;
  try {
    if (action === "pause") {
      const job = state.jobs.find((entry) => entry.id === id);
      if (job && job.status === "paused") await api.resumeJob(id);
      else await api.pauseJob(id);
    } else if (action === "find-source") {
      const job = state.jobs.find((entry) => entry.id === id);
      if (job) openSourceFinder(job.input);
    } else if (action === "retry") {
      await api.retryJob(id);
    } else if (action === "retry-host") {
      await api.retryJob(id, { host: button.dataset.host });
    } else if (action === "folder") {
      await api.openFolder(id);
    } else if (action === "remove") {
      await api.removeJob(id);
    }
  } catch (error) {
    els.footerStatus.textContent = error && error.message ? error.message : "Action failed";
  }
});

async function runQueueAction(run, fallback) {
  try {
    await run();
  } catch (error) {
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      fallback
    );
  }
}

for (const button of document.querySelectorAll("[data-queue-filter]")) {
  button.addEventListener("click", () => {
    state.queue.filter = button.dataset.queueFilter;
    renderJobs();
  });
}

els.queueSearch.addEventListener("input", () => {
  state.queue.query = els.queueSearch.value;
  renderJobs();
});

els.queueReset.addEventListener("click", () => {
  state.queue.filter = "all";
  state.queue.query = "";
  els.queueSearch.value = "";
  renderJobs();
  els.queueSearch.focus();
});

els.queuePauseAll.addEventListener("click", () =>
  runQueueAction(() => api.pauseAllJobs(), "Could not pause the queue.")
);
els.queueResumeAll.addEventListener("click", () =>
  runQueueAction(() => api.resumeAllJobs(), "Could not resume the queue.")
);
els.queueClearFinished.addEventListener("click", () =>
  runQueueAction(() => api.clearFinishedJobs(), "Could not clear finished downloads.")
);

els.favoritesMode.addEventListener("click", () => {
  if (state.library.mode === "favorites") exitFavoritesMode();
  else enterFavoritesMode();
});

els.collectionCheck.addEventListener("click", () => requestSavedCheck(false));
els.collectionRetryFailed.addEventListener("click", () => requestSavedCheck(true));
els.favoritesCheck.addEventListener("click", () => requestSavedCheck(false));
els.favoritesRetryFailed.addEventListener("click", () => requestSavedCheck(true));

els.collectionList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-collection-action]");
  if (!button || button.disabled) return;
  handleCollectionAction(button);
});

els.collectionEmptyAction.addEventListener("click", () => {
  if (state.collection.emptyAction === "retry") {
    loadCollection();
    return;
  }
  openLibrary({
    query: "",
    sort: "updated",
    categories: [],
    tags: [],
    tagMatch: "all",
    minViews: 0,
  });
});

els.gameDetailTags.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tag-id]");
  if (!button) return;
  const id = Number(button.dataset.tagId);
  if (!id) return;
  openLibrary({
    query: "",
    sort: "updated",
    categories: [],
    tags: [{ id, name: button.dataset.tagName || "" }],
    tagMatch: "all",
    minViews: 0,
  });
});

els.gameFavoriteButton.addEventListener("click", () => {
  if (!state.game.item) return;
  toggleFavorite(state.game.item, state.game.details);
});

els.gameOpenPage.addEventListener("click", async () => {
  const game = state.game;
  const url = (game.item && game.item.url) || game.url;
  if (!url) return;
  try {
    await api.openExternal(url);
    setGameNote("Opened the game page in your browser.", "ok");
  } catch (error) {
    setGameNote(
      cleanErrorMessage(error && error.message, "Could not open the game page."),
      "error"
    );
  }
});

els.gameCopyTitle.addEventListener("click", async () => {
  const game = state.game;
  const title =
    (game.details && game.details.title) ||
    (game.item && game.item.title) ||
    "Game";
  try {
    await api.copyText(String(title));
    setGameNote("Title copied.", "ok");
  } catch (error) {
    setGameNote(
      cleanErrorMessage(error && error.message, "Could not copy the title."),
      "error"
    );
  }
});

document.addEventListener("click", (event) => {
  const button = event.target.closest(".game-favorite");
  if (!button || button.disabled) return;
  const url = button.dataset.url;
  if (!url) return;
  event.preventDefault();
  const target = normalizeGameUrl(url);
  const item =
    findGameItem(url) ||
    favoriteItems().find((entry) => normalizeGameUrl(entry.url) === target) || {
      url,
      title: button.dataset.title || "Game",
      image: "",
      languages: [],
      postId: 0,
      views: 0,
      updatedAt: "",
      updatedLabel: "",
    };
  const details =
    state.view === "game" &&
    state.game.item &&
    normalizeGameUrl(state.game.item.url) === target
      ? state.game.details
      : null;
  toggleFavorite(item, details);
});

els.presetSave.addEventListener("click", savePresetFromUI);
els.presetName.addEventListener("input", () => {
  clearPresetError();
  setPresetStatus("");
});
els.presetName.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  savePresetFromUI();
});
els.presetList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-preset-id]");
  if (!button) return;
  const id = button.dataset.presetId;
  if (button.classList.contains("preset-delete")) deletePreset(id);
  else if (button.classList.contains("preset-apply")) applyPreset(id);
});

els.openSettings.addEventListener("click", openSettings);
els.themeToggle.addEventListener("click", toggleTheme);
els.networkMode.addEventListener("change", () => {
  updateNetworkUI();
  saveNetworkFromUI();
});
els.customProxyUrl.addEventListener("change", () => saveNetworkFromUI());
els.customProxyUrl.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  saveNetworkFromUI();
});
els.proxyDownloads.addEventListener("change", () => saveNetworkFromUI());
els.downloadConcurrency.addEventListener("change", saveDownloadSettingsFromUI);
els.autoExtract.addEventListener("change", saveDownloadSettingsFromUI);
els.keepArchives.addEventListener("change", saveDownloadSettingsFromUI);
els.networkTest.addEventListener("click", testNetworkConnection);
els.settingsClose.addEventListener("click", () => els.settingsDialog.close());
els.openLogs.addEventListener("click", () => api.openLogs());

els.netBannerClose.addEventListener("click", () => {
  state.netNoticeDismissed = true;
  hideNetNotice();
});

els.welcomeDialog.addEventListener("close", () => {
  markWelcomeSeen();
  refreshNetNotice();
});

els.welcomeDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
});

els.welcomeAutoExtract.addEventListener("change", updateWelcomeDownloadUI);
els.welcomeNetworkMode.addEventListener("change", () => {
  clearWelcomeError();
  updateWelcomeNetworkUI();
});
els.welcomeProxyUrl.addEventListener("input", clearWelcomeError);
els.welcomeTheme.addEventListener("change", () => {
  applyTheme(els.welcomeTheme.value);
});

els.welcomeChoose.addEventListener("click", async () => {
  try {
    const dir = await api.chooseDir();
    if (!dir) return;
    state.settings = await api.getSettings();
    els.welcomeDir.value = dir;
    els.downloadDir.value = dir;
    clearWelcomeError();
  } catch (error) {
    showWelcomeError(error && error.message);
  }
});

els.welcomeStart.addEventListener("click", finishWelcome);
els.welcomeGuide.addEventListener("click", () => openGuide("start", els.welcomeGuide));

els.openGuide.addEventListener("click", () => openGuide("start", els.openGuide));
els.guideClose.addEventListener("click", () => els.guideDialog.close());
els.guideDialog.addEventListener("click", (event) => {
  if (event.target === els.guideDialog) els.guideDialog.close();
});
els.guideDialog.addEventListener("close", () => {
  const target = guideReturnFocus;
  guideReturnFocus = null;
  if (
    target &&
    target.isConnected &&
    !target.disabled &&
    typeof target.focus === "function" &&
    target.getClientRects().length > 0
  ) {
    target.focus();
  }
});
els.guideSelect.addEventListener("change", () => {
  showGuideTopic(els.guideSelect.value);
});
els.guideNav.addEventListener("click", (event) => {
  const button = event.target.closest("[data-guide-nav]");
  if (!button) return;
  showGuideTopic(button.dataset.guideNav);
});

document.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-guide-topic]");
  if (!trigger) return;
  event.preventDefault();
  openGuide(trigger.dataset.guideTopic, trigger);
});

els.autoCheckUpdates.addEventListener("change", async () => {
  const checked = els.autoCheckUpdates.checked;
  try {
    state.settings = await api.updateSettings({ autoCheckUpdates: checked });
  } catch (error) {
    els.footerStatus.textContent = cleanErrorMessage(
      error && error.message,
      "Could not save the update setting."
    );
  }
  renderUpdateUI();
});
els.updateCheckNow.addEventListener("click", checkForUpdatesFromUI);
els.updateOpenRelease.addEventListener("click", openUpdateReleasePage);
els.updateSettingsPrimary.addEventListener("click", () => {
  runUpdateAction(els.updateSettingsPrimary.dataset.updateAction);
});
els.updateBannerPrimary.addEventListener("click", () => {
  runUpdateAction(els.updateBannerPrimary.dataset.updateAction);
});
els.updateBannerLater.addEventListener("click", () => {
  if (state.update && state.update.availableVersion) {
    state.updateDismissedVersion = state.update.availableVersion;
  }
  renderUpdateUI();
});

els.chooseDir.addEventListener("click", async () => {
  const dir = await api.chooseDir();
  if (dir) {
    state.settings = await api.getSettings();
    els.downloadDir.value = dir;
    els.welcomeDir.value = dir;
  }
});

els.openDownloads.addEventListener("click", () => api.openDownloads());

for (const tab of viewTabs) {
  tab.addEventListener("click", () => setView(tab.dataset.view));
}

els.headerSearch.addEventListener("click", () => setView("library"));

els.quickPaths.addEventListener("click", (event) => {
  const button = event.target.closest(".quick-path");
  if (!button) return;
  const category = Number(button.dataset.category) || 0;
  openLibrary({
    query: "",
    sort: button.dataset.sort || "updated",
    categories: category ? [category] : [],
    tags: [],
    tagMatch: "all",
    minViews: 0,
  });
});

els.homeTagCloud.addEventListener("click", (event) => {
  const button = event.target.closest("[data-tag-id]");
  if (!button) return;
  openLibrary({
    query: "",
    sort: "updated",
    categories: [],
    tags: [{ id: Number(button.dataset.tagId), name: button.dataset.tagName || "" }],
    tagMatch: "all",
    minViews: 0,
  });
});

els.homeRetry.addEventListener("click", () => loadHome());

els.homeLibrary.addEventListener("click", () => {
  openLibrary({
    query: "",
    sort: "updated",
    categories: [],
    tags: [],
    tagMatch: "all",
    minViews: 0,
  });
});

els.languageFilter.addEventListener("click", (event) => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  const id = Number(button.dataset.category) || 0;
  const library = state.library;

  if (!id) {
    library.categories = [];
  } else {
    const next = new Set(library.categories);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    library.categories = [...next];
  }

  syncFilterControls();
  loadLibrary({ reset: true });
});

els.viewsFilter.addEventListener("change", () => {
  state.library.minViews = Number(els.viewsFilter.value) || 0;
  syncFilterControls();
  loadLibrary({ reset: true });
});

els.filtersClear.addEventListener("click", () => {
  const library = state.library;
  library.categories = [];
  library.tags = [];
  library.tagMatch = "all";
  library.minViews = 0;
  syncFilterControls();
  renderTagResults();
  loadLibrary({ reset: true });
  els.tagSearchInput.focus();
});

els.tagChips.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-tag]");
  if (!button) return;
  const id = Number(button.dataset.removeTag);
  state.library.tags = state.library.tags.filter((tag) => tag.id !== id);
  syncFilterControls();
  renderTagResults();
  loadLibrary({ reset: true });
  els.tagSearchInput.focus();
});

els.libraryPopularTags.addEventListener("click", (event) => {
  const button = event.target.closest("[data-tag-id]");
  if (!button) return;
  toggleLibraryTag({
    id: Number(button.dataset.tagId),
    name: button.dataset.tagName || "",
  });
});

els.tagMatchAll.addEventListener("click", () => {
  state.library.tagMatch = "all";
  syncTagMatch();
  if (state.library.tags.length) loadLibrary({ reset: true });
});

els.tagMatchAny.addEventListener("click", () => {
  state.library.tagMatch = "any";
  syncTagMatch();
  if (state.library.tags.length) loadLibrary({ reset: true });
});

els.tagRetry.addEventListener("click", () => loadTagResults(els.tagSearchInput.value.trim()));

let tagSearchTimer = 0;
els.tagSearchInput.addEventListener("input", () => {
  clearTimeout(tagSearchTimer);
  const query = els.tagSearchInput.value.trim();
  tagSearchTimer = setTimeout(() => loadTagResults(query), 250);
});

els.tagSearchInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const query = els.tagSearchInput.value.trim();

  if (!els.tagError.hidden) {
    loadTagResults(query);
    return;
  }
  if (state.tagsSearch.loading || query !== state.tagsSearch.query) {
    clearTimeout(tagSearchTimer);
    loadTagResults(query);
    return;
  }

  const first = state.tagsSearch.results[0];
  if (first) toggleLibraryTag(first);
});

els.blacklistChips.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-remove-blacklist]");
  if (!button) return;
  const id = Number(button.dataset.removeBlacklist);
  const next = blacklistedTags().filter((tag) => tag.id !== id);
  try {
    await saveBlacklist(next);
    els.blacklistInput.focus();
  } catch (error) {
    showBlacklistError(error && error.message ? error.message : "Could not save the blacklist.");
  }
});

els.blacklistResults.addEventListener("click", (event) => {
  const button = event.target.closest("[data-blacklist-id]");
  if (!button) return;
  const item = state.blacklistSearch.results.find(
    (entry) => entry.id === Number(button.dataset.blacklistId)
  );
  if (item) toggleBlacklistTag(item);
});

els.blacklistRetry.addEventListener("click", () =>
  loadBlacklistResults(els.blacklistInput.value.trim())
);

let blacklistTimer = 0;
els.blacklistInput.addEventListener("input", () => {
  clearTimeout(blacklistTimer);
  const query = els.blacklistInput.value.trim();
  blacklistTimer = setTimeout(() => loadBlacklistResults(query), 250);
});

els.blacklistInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const query = els.blacklistInput.value.trim();

  if (!els.blacklistError.hidden) {
    loadBlacklistResults(query);
    return;
  }
  if (state.blacklistSearch.loading || query !== state.blacklistSearch.query) {
    clearTimeout(blacklistTimer);
    loadBlacklistResults(query);
    return;
  }

  const first = state.blacklistSearch.results[0];
  if (first) toggleBlacklistTag(first);
});

els.filtersOpen.addEventListener("click", () => {
  const open = els.viewLibrary.classList.toggle("filters-open");
  els.filtersOpen.setAttribute("aria-expanded", open ? "true" : "false");
  if (!open) return;
  els.filtersHeading.focus();
  els.filtersPanel.scrollIntoView({
    block: "start",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
});

els.filtersClose.addEventListener("click", () => {
  els.viewLibrary.classList.remove("filters-open");
  els.filtersOpen.setAttribute("aria-expanded", "false");
  els.filtersOpen.focus();
});

els.gameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.library.mode === "favorites") {
    renderFavoritesMode();
    els.gameQuery.focus();
    return;
  }
  loadLibrary({ reset: true });
});

els.gameSort.addEventListener("change", () => {
  if (state.library.mode === "favorites") renderFavoritesMode();
  else loadLibrary({ reset: true });
});

els.gameMore.addEventListener("click", () => loadLibrary({ append: true }));

els.gameRetry.addEventListener("click", () => {
  const request = state.library.lastRequest;
  if (request && request.append) loadLibrary({ append: true, page: request.page });
  else loadLibrary({ reset: true });
});

els.gameClear.addEventListener("click", () => {
  const action = state.library.emptyAction;
  const library = state.library;

  if (action === "favoriteQuery") {
    els.gameQuery.value = "";
    renderFavoritesMode();
    els.gameQuery.focus();
    return;
  }

  if (action === "query" || action === "both") els.gameQuery.value = "";
  if (action === "filters" || action === "both") {
    library.categories = [];
    library.tags = [];
    library.tagMatch = "all";
    library.minViews = 0;
  }

  syncFilterControls();
  loadLibrary({ reset: true });
  els.gameQuery.focus();
});

els.gameBack.addEventListener("click", closeGame);

els.gameRetry.addEventListener("click", () => {
  if (state.game.item) loadGameDetails(state.game.item);
});

els.gameAddButton.addEventListener("click", () => {
  if (!state.game.item) return;
  if (els.gameAddButton.dataset.mode === "open") {
    setView("queue");
    return;
  }
  addGameFromView();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || state.view !== "game") return;
  if (
    els.settingsDialog.open ||
    els.sourceFinderDialog.open ||
    els.welcomeDialog.open ||
    els.guideDialog.open
  ) {
    return;
  }
  event.preventDefault();
  closeGame();
});

document.addEventListener("click", (event) => {
  if (event.defaultPrevented) return;
  const link = event.target.closest(".feature-link, .release-link, .game-link");
  if (!link) return;

  event.preventDefault();
  const url = link.dataset.url || link.href;
  const item = findGameItem(url) || itemFromLink(link);
  openGame(item, link);
});

document.addEventListener("auxclick", (event) => {
  if (event.button !== 1) return;
  const link = event.target.closest(".feature-link, .release-link, .game-link");
  if (link) event.preventDefault();
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest(".game-add");
  if (!button) return;
  const url = button.dataset.url;
  if (!url) return;

  if (button.dataset.mode === "open") {
    setView("queue");
    return;
  }

  const library = state.library;
  if (library.adding.has(url)) return;
  const title = button.dataset.title || "the game";
  library.adding.add(url);
  clearGameError();
  syncAddButtons();

  try {
    const result = await api.addJob(url);
    if (result && result.duplicate) {
      const jobs = await api.getJobs().catch(() => null);
      if (jobs) {
        state.jobs = jobs;
        renderJobs();
      }
      if (state.view === "library") {
        els.gameStatus.textContent = "Already in the queue.";
      } else {
        els.footerStatus.textContent = "Already in the queue.";
      }
    } else if (state.view === "library") {
      els.gameStatus.textContent = "Added " + title + " to the queue.";
    } else {
      els.footerStatus.textContent = "Added to the queue.";
    }
  } catch (error) {
    const message = cleanErrorMessage(error && error.message, "Could not add the game.");
    if (state.view === "library") showGameError(message);
    else els.footerStatus.textContent = message;
  } finally {
    library.adding.delete(url);
    syncAddButtons();
  }
});

els.settingsDialog.addEventListener("click", (event) => {
  if (event.target === els.settingsDialog) els.settingsDialog.close();
});

api.onJobs((jobs) => {
  state.jobs = jobs;
  renderJobs();
  syncAddButtons();
  if (state.view === "game") renderGameActions();
});

api.onLibraryUpdate(applySavedUpdatePayload);
api.onUpdateState((update) => {
  state.update = update;
  if (update && update.status === "downloading") state.updateDismissedVersion = "";
  renderUpdateUI();
});

renderQuickPaths();
syncFilterControls();
setView("home", { focus: false });

(async function init() {
  const version = await api.getVersion().catch(() => "");
  state.appVersion = version || "";
  els.footerVersion.textContent = version ? "v" + version : "";
  state.update = await api.getUpdateState().catch(() => null);
  await loadSettings();
  if (!state.settings.hasSeenWelcome) openWelcome();
  state.jobs = await api.getJobs();
  renderJobs();
  syncAddButtons();
})();
