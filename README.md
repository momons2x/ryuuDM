# RyuuDM

A desktop window into a large visual novel library, with a download queue that does the mirror hunting.

The library is a maze of covers, tags, and pages that hide their files behind a knot of mirrors. RyuuDM pulls the useful parts into one place: shelves you can scan, filters that narrow the stack, and a queue that keeps working while you browse.

## What it does

- **Home.** A featured mosaic, New English releases, Latest updates, and a row of popular tags. Open a cover for the game details, or add a release straight from the list.
- **Library.** Search by title or code. Narrow by Japanese, English, or machine translation. Stack tags with Match all or Match any, set a minimum view count, sort, and page through the results. Blacklist tags you never want to see, and those games stay out of the library and home page.
- **Favorites and saved filters.** Use Save on a game card or game page to keep a game in Favorites. Switch the library to Favorites to search and sort those games locally without loading a new page. Save the current search, language, tag, view, and sort setup as a named filter, then apply it again or delete it when it is no longer useful.
- **Game details.** Open any cover or result for the cover, languages, dates, tags, description, size, and the mirror hosts listed on the game page. Use a tag to open a filtered library view, open the original page in your browser, copy the title, or save the game. Add to the queue from there; RyuuDM still picks a mirror by your host priority.
- **Queue.** Add a game from the details view or a card, paste a game page, or paste a direct mirror link. For game pages, RyuuDM reads the page, ranks the mirrors by your host priority, and queues the first working file. Dead mirrors are skipped. Links already in the queue are skipped, so pasting a link again will not create a second download. Run one to five downloads together, filter the queue by state, search by title, file, host, or link, pause or resume everything, and clear finished downloads. Paused transfers keep their place and resume later.
- **Auto-extract.** When a finished download is a `.zip`, `.rar`, or `.7z` archive, RyuuDM extracts it into a folder named after the game and shows progress on the queue row. Stop an extraction and resume it later without downloading again. If extraction fails, use Retry extract to try the archive again. Archives use the password `ryuugames.com`. 7-Zip is bundled, so no extra install is needed.
- **Theme.** Switch between light and dark from the header. The choice is saved with your settings.
- **Network.** Three modes for the catalog. Built-in bypass is the default: it resolves names over DNS-over-HTTPS and splits the first TLS packet locally to get past ISP DNS and SNI blocks, and it runs on your computer with no relay server. Direct uses the normal connection. Custom proxy sends catalog requests through an address you supply, such as Tor or Cloudflare WARP. Mirror downloads stay direct unless you turn on Apply to mirror downloads.
- **Settings.** Choose the download folder, set how many downloads run at once, turn auto-extract on or off, keep archive files after extraction, set the network mode, reorder the mirror hosts, manage your blacklisted tags, and open the log folder.
- **First run.** The setup dialog asks for a download folder, download count, extraction choices, theme, and network mode before you start. Existing settings are kept, and you can change any choice later in Settings.

## Download

Windows 10 or 11, 64-bit. The app needs an internet connection and the system `curl`, which ships with Windows.

### Installer

Download `RyuuDM-Setup-0.5.1.exe` from [Releases](https://github.com/momons2x/ryuuDM/releases/latest) and run it. It installs for your user by default, so it does not need an administrator account.

### Portable

Download `RyuuDM-0.5.1-portable.exe` from the same release and run it. Nothing is installed. Settings and queue data still live in `%APPDATA%\ryuudm`.

The builds are not code-signed, so Windows SmartScreen may show a warning. Use "More info" then "Run anyway" if you downloaded the file from this repository and trust it.

### From source

```
npm install
npm start
```

Node.js and npm are required.

## Import links

Paste one link per line in the add box. RyuuDM accepts Ryuugames game pages and direct links from supported mirror hosts, including mega.nz, mediafire.com, pixeldrain.com, buzzheavier.com, vikingfile.com, and datanodes.to. Each new link becomes its own download. Links already in the queue are skipped, including duplicate lines from the same paste.

## Troubleshooting

If the catalog does not load, check your connection first. Some networks block the library site through DNS or SNI filtering. Open Settings, then Network, and try Built-in bypass, which stays on this computer. If you already run a proxy such as Tor (`socks5h://127.0.0.1:9050`) or Cloudflare WARP (`http://127.0.0.1:40000`), choose Custom proxy and paste the address.

Mirror downloads stay direct by default. Turn on Apply to mirror downloads only if a mirror is also blocked, since a slow proxy will slow large files down too.

Logs live in `%APPDATA%\ryuudm\logs\app.log`. Open the folder from Settings, then Open logs. The queue and settings are in `%APPDATA%\ryuudm`; writes are atomic, so a crash should not leave a half-written file.

If a mirror is dead, the queue skips it and tries the next host in your priority list. If every mirror fails, use Retry, or remove the failed download and add the game again.

## Privacy

RyuuDM has no accounts and no telemetry. It requests the library site and the mirror hosts you download from. Queue, settings, and logs stay on your computer.

The built-in bypass runs inside the app on `127.0.0.1` and does not send your traffic through a third-party server. A custom proxy does route your catalog traffic through the proxy you choose, so use one you control and trust.

## About the library

RyuuDM is an unofficial front end. The catalog, covers, game pages, and mirror files belong to the library and the hosts it links to. It is not affiliated with the library. Respect the library's terms and the law where you live.

## License

MIT. See [LICENSE](LICENSE).
