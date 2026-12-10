# RyuuDM --- Project Plan

**Project:** Ryuugames Download Manager (RyuuDM)\
**Target:** Personal-use Windows desktop application\
**Primary goal:** Reduce repetitive manual work when navigating
supported download flows and managing downloads from Ryuugames and mixed
file hosts.

## 1. Product concept

RyuuDM is a local-first desktop download manager with three main
subsystems:

1.  **Resolver:** Opens a submitted page in an isolated browser, tracks
    navigation, and recognizes supported download flows.
2.  **Download orchestrator:** Detects supported file hosts and hands
    off accessible download URLs or supported host workflows.
3.  **Download manager:** Queues, monitors, pauses, resumes, retries,
    and records downloads.

The app should automate ordinary navigation and supported download
steps. CAPTCHA, login, access restrictions, and other required human
checks remain manual. It must not bypass authentication, CAPTCHA, or
host access controls.

## 2. Recommended architecture

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Desktop shell           Tauri 2                 Windows application,
                                                  lifecycle, IPC

  Frontend                React + TypeScript +    Dashboard and user
                          Tailwind CSS            interaction

  Core backend            Rust                    Job orchestration,
                                                  validation,
                                                  persistence, security

  Browser automation      Node.js + Playwright +  Isolated browser,
                          Chromium                navigation tracking,
                                                  page interaction

  Download engine         aria2                   Transfer, queue,
                                                  pause/resume, retry,
                                                  progress

  Database                SQLite                  Jobs, navigation logs,
                                                  host configuration,
                                                  settings
  -----------------------------------------------------------------------

**Architecture principle:** Keep the Tauri WebView for the application
UI. Run Playwright in a separate worker process and communicate with it
through a controlled local interface. Rust owns application state and
coordinates the worker and aria2.

## 3. Core workflow

1.  User pastes one Ryuugames URL.
2.  Backend validates and normalizes the URL.
3.  Playwright opens it in an isolated browser context.
4.  Resolver tracks redirects, page transitions, popups, and relevant
    network events.
5.  A known site or shortlink adapter handles supported page patterns.
6.  Ordinary countdowns and recognized download buttons may be handled
    automatically.
7.  If a CAPTCHA, login, or other human check appears, pause and hand
    control to the user.
8.  Detect the resulting file host.
9.  Use a compatible host adapter or generic HTTP handling to identify
    an accessible download.
10. Validate the candidate and add it to the aria2 queue.
11. Persist progress and history in SQLite.

## 4. Modular resolver design

Use adapters instead of a large collection of hard-coded conditionals.

Suggested adapter contract:

``` ts
interface ResolverAdapter {
  id: string;
  domains: string[];
  detect(context: PageContext): Promise<boolean>;
  resolve(context: PageContext): Promise<ResolveResult>;
}

type ResolveResult =
  | {
      status: "resolved";
      url: string;
      filename?: string;
      size?: number;
    }
  | {
      status: "manual";
      reason: string;
    }
  | {
      status: "unsupported";
      reason: string;
    };
```

Suggested modules:

-   `resolver-engine`: selects and runs adapters.
-   `navigation-tracker`: records redirects and navigation events.
-   `candidate-detector`: identifies possible download candidates.
-   `state-machine`: controls resolver lifecycle.
-   `browser-manager`: starts and manages isolated browser contexts.
-   `adapters/ryuugames`: handles supported Ryuugames page patterns.
-   `adapters/shortlinks`: handles known, supported shortlink patterns.
-   `adapters/hosts`: host-specific integrations.

Host adapters are capability-specific. MEGA, Google Drive, TeraBox, and
generic HTTP downloads may require different workflows. Do not assume
every host exposes a direct URL or supports the same automation method.

## 5. Download manager

Use aria2 rather than building a transfer engine from scratch.

MVP capabilities:

-   Add downloads to a queue.
-   Show progress, speed, file size, and status.
-   Pause and resume.
-   Retry failed transfers.
-   Limit concurrent downloads.
-   Set a download directory.
-   Detect duplicates.
-   Persist history and recover job state after restart.

Suggested lifecycle:

`Pending → Resolving → Ready → Queued → Downloading → Completed`

Additional states: `AwaitingUser`, `Paused`, `Failed`, and
`Unsupported`.

## 6. MVP scope

### Phase 1 --- Functional foundation

-   Tauri desktop shell and React dashboard.
-   Rust backend and IPC commands.
-   SQLite persistence.
-   Paste URL and validate input.
-   Playwright worker and isolated browser context.
-   Navigation and redirect history.
-   Generic HTTP download support.
-   aria2 integration.
-   Queue, pause, resume, retry, and history.

**Phase 1 success criterion:** A submitted URL can be inspected,
navigations are recorded, an accessible generic HTTP file URL can be
validated, and the file can be downloaded and managed through the app.

### Phase 2 --- Ryuugames resolver

-   Ryuugames page adapter.
-   Supported shortlink detection.
-   Countdown handling.
-   Recognized download CTA detection.
-   Popup handling.
-   Manual CAPTCHA/login handoff.
-   Resolver debugging panel.

### Phase 3 --- Mixed file-host support

Prioritize hosts based on actual usage and available supported
workflows:

-   MEGA adapter.
-   Google Drive adapter.
-   TeraBox adapter.
-   Generic HTTP adapter.
-   Host capability detection.
-   Filename and size detection.
-   Integrity verification where a checksum is available.

### Phase 4 --- Quality of life

-   Bulk URL import.
-   Automatic queue processing.
-   Duplicate detection.
-   Download categories.
-   Notifications.
-   Session and queue recovery after restart.

## 7. Suggested monorepo structure

``` text
ryuudm/
├── apps/
│   ├── desktop/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── features/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── downloads/
│   │   │   │   ├── resolver/
│   │   │   │   ├── hosts/
│   │   │   │   └── settings/
│   │   │   └── lib/
│   │   └── src-tauri/
│   └── resolver-worker/
│       └── src/
│           ├── browser/
│           ├── resolver/
│           └── adapters/
├── packages/
│   ├── shared/
│   ├── database/
│   └── host-contracts/
├── binaries/
│   └── aria2c/
├── docs/
│   ├── architecture.md
│   ├── resolver-flow.md
│   └── host-adapters.md
└── package.json
```

## 8. Initial data model

Start with four SQLite tables:

-   **downloads:** ID, title, original URL, final URL, filename, file
    size, status, progress, timestamps.
-   **navigation_logs:** ID, download ID, URL, domain, event type,
    timestamp.
-   **hosts:** ID, domain, adapter identifier, enabled state.
-   **settings:** key and value.

Store cookies, tokens, and other sensitive session material in the
operating system's secure credential storage rather than plaintext
SQLite.

## 9. Security and reliability requirements

-   Validate every submitted URL and every redirect destination.
-   Block access to localhost, private IP ranges, and internal network
    endpoints to prevent SSRF.
-   Restrict adapters to explicitly recognized domains and patterns.
-   Use isolated browser profiles; do not reuse the user's personal
    browser profile.
-   Bind aria2 RPC to loopback only and require a random secret token.
-   Keep worker permissions narrow and avoid arbitrary shell execution.
-   Validate filename, MIME type, size, and checksum when available.
-   Never auto-execute downloaded files.
-   Keep CAPTCHA, login, and access-control checks as user actions.
-   Avoid sending URLs, cookies, or tokens to third-party resolver
    services without explicit user consent.

## 10. Development sequence

  Sprint   Deliverable
  -------- --------------------------------------------------------
  1        Tauri shell, React dashboard, basic navigation
  2        Rust commands, IPC, SQLite
  3        Playwright worker and browser lifecycle
  4        Navigation tracker, redirect logs, candidate detection
  5        aria2 integration and download queue
  6        Ryuugames adapter and manual handoff
  7        Host adapters, error handling, hardening

A rough initial estimate is **1--2 focused weeks for the foundation
MVP**, excluding robust multi-host integrations. Host support should be
estimated separately after testing each host's supported workflow.

## 11. Definition of done for the first MVP

The first MVP is complete when:

-   The desktop app starts reliably.
-   A user can paste a URL.
-   The isolated browser can navigate to the page.
-   Redirects and navigation events are visible in the app.
-   Human-required checks pause the flow and allow manual interaction.
-   A supported, accessible generic HTTP download can be added to aria2.
-   Progress, pause, resume, retry, and completion work.
-   Jobs and history survive an application restart.

## 12. Reference documentation

-   Tauri: https://v2.tauri.app/
-   Playwright: https://playwright.dev/docs/intro
-   Playwright network events: https://playwright.dev/docs/network
-   aria2 manual and RPC: https://aria2.github.io/manual/en/html/
-   SQLite documentation: https://www.sqlite.org/docs.html

------------------------------------------------------------------------

**Guiding principle:** Build and validate the browser-to-download
pipeline first. Treat every file host as a separate adapter with
explicit capabilities. This keeps the core application maintainable as
host behavior changes.
