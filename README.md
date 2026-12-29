# RyuuDM

A desktop window into a large visual novel library, with a download queue that does the mirror hunting and other-source fallback.

The library is a maze of covers, tags, and pages that hide their files behind a knot of mirrors. RyuuDM pulls the useful parts into one place: shelves you can scan, filters that narrow the stack, and a queue that keeps working while you browse.

## What it does

- **Home.** A featured mosaic, New English releases, Latest updates, and a row of popular tags. Open a cover for the game details, or add a release straight from the list.
- **Catalog.** Search by title or code. Narrow by Japanese, English, or machine translation. Stack tags with Match all or Match any, set a minimum view count, sort, and page through the results. Blacklist tags you never want to see, and those games stay out of the catalog and home page.
- **Favorites and saved filters.** Use Save on a game card or game page to keep a game in Favorites. Switch the catalog to Favorites to search and sort those games locally without loading a new page. Save the current search, language, tag, view, and sort setup as a named filter, then apply it again or delete it when it is no longer useful.
- **Library.** Finished downloads are saved to your Library with their cover, source, host, file status, and download date. Open the folder, open the game or source page, extract an archive that was left behind, or remove the entry. Removing an entry leaves its files on disk.
- **Source checks.** Use Check for changes in Library or Favorites to look for updated game pages, sizes, titles, or new posts. Checks are manual and share one request per game page. Results show an update badge and reason, while failed checks can be retried with Retry failed checks.
- **Game details.** Open any cover or result for the cover, languages, dates, tags, description, size, and the mirror hosts listed on the game page. Use a tag to open a filtered catalog view, open the original page in your browser, copy the title, or save the game. Add to the queue from there; RyuuDM starts with Ryuugames and tries its mirrors by your host priority.
- **Queue.** Add a game from the details view or a card, paste a game page, or paste a direct mirror link. For game pages, RyuuDM reads the page, ranks the mirrors by your host priority, and queues the first working file. Dead mirrors are skipped. Links already in the queue are skipped, so pasting a link again will not create a second download. Run one to five downloads together, filter the queue by state, search by title, file, host, source, or link, pause or resume everything, and clear finished downloads. Paused transfers keep their place and resume later. When a download fails, the row lists each failed attempt, including which source it came from. Use Retry all to start the source chain over, Retry this host to try one Ryuugames mirror again, or Find source to pick a different page.
- **Other sources.** When a Ryuugames game page has no working mirror, RyuuDM searches the other sources enabled in Settings, in your order: WWX Games, Otomi Games, and Kimochi. Automatic fallback is used only when it finds one clear matching page. Direct links never fall back. Use Find another source on the Queue page, or Find source on a failed Ryuugames row, to search all three sites and pick a matching page yourself. A source you pick is tried first, then Ryuugames, then the remaining enabled sources. Kimochi opens a verification window; complete the check there and wait for the link. Closing the window cancels that Kimochi attempt.
- **Auto-extract.** When a finished download is a `.zip`, `.rar`, or `.7z` archive, RyuuDM extracts it into a folder named after the game and shows progress on the queue row. Stop an extraction and resume it later without downloading again. If extraction fails, use Retry extract on the queue row or Extract in Library to try the archive again. Archives use the password for their source: `ryuugames.com` for Ryuugames, `otomi-games.com` for Otomi Games, `kimochi.info` for Kimochi, and no password for WWX Games. 7-Zip is bundled, so no extra install is needed.
- **Guide.** Open Guide in the header for a short walkthrough of each part of the app. Contextual links such as How filters work and How updates work open the matching topic. The welcome dialog also links to the guide.
- **Theme.** Switch between light and dark from the header. The choice is saved with your settings.
- **Network.** Three modes for the catalog. Built-in bypass is the default: it resolves names over DNS-over-HTTPS and splits the first TLS packet locally to get past ISP DNS and SNI blocks, and it runs on your computer with no relay server. Direct uses the normal connection. Custom proxy sends catalog requests through an address you supply, such as Tor or Cloudflare WARP. Mirror downloads stay direct unless you turn on Apply to mirror downloads.
- **Updates.** Installed builds check GitHub releases automatically and tell you when a newer version is ready. Nothing downloads until you choose Download update, and nothing installs until you choose Restart and update. Portable builds open the release page so you can replace the portable file yourself. Automatic checks can be turned off in Settings.
- **Settings.** Choose the download folder, set how many downloads run at once, turn auto-extract on or off, keep archive files after extraction, set the network mode, reorder the mirror hosts, choose which other sources to use and their order, manage your blacklisted tags, check for updates, and open the log folder.
- **First run.** The setup dialog asks for a download folder, download count, extraction choices, theme, and network mode before you start. Existing settings are kept, and you can change any choice later in Settings.

## Download

Windows 10 or 11, 64-bit. The app needs an internet connection and the system `curl`, which ships with Windows.

### Installer

Download `RyuuDM-Setup-1.0.0.exe` from [Releases](https://github.com/momons2x/ryuuDM/releases/latest) and run it. It installs for your user by default, so it does not need an administrator account.

### Portable

Download `RyuuDM-1.0.0-portable.exe` from the same release and run it. Nothing is installed. Settings and queue data still live in `%APPDATA%\ryuudm`.

The builds are not code-signed, so Windows SmartScreen may show a warning. Use "More info" then "Run anyway" if you downloaded the file from this repository and trust it.

### From source

```
npm install
npm start
```

Node.js and npm are required. When you run from source, RyuuDM uses development mode and does not check for or install updates.

## Updates

Installed builds check GitHub releases shortly after launch and every six hours while the app is open. You can also open Settings, then Updates, and choose Check for updates. When a new version is found, choose Download update. Once the download finishes, choose Restart and update. If queue items are active, RyuuDM asks before restarting; the queue is saved and resumes on the next launch.

Portable builds check the release feed and offer Open release page. Download the new portable exe from that page and replace your current file. Settings, queue data, and Library stay in `%APPDATA%\ryuudm`.

Nothing downloads or installs on its own. Turn off Check for updates automatically in Settings if you prefer to check manually. Use Release page to open the latest GitHub release in your browser.

## Releasing a new version

In-app updates read the `latest.yml` file attached to the latest non-draft, non-prerelease GitHub release. Installed builds download the installer listed there. Portable builds read only its version number.

1. Bump `version` in `package.json` and `package-lock.json`, or run `npm version X.Y.Z --no-git-tag-version`, and update the filenames in this README.
2. Run `npm test`.
3. Run `npm run dist`.
4. Check that `dist` contains `RyuuDM-Setup-X.Y.Z.exe`, `RyuuDM-Setup-X.Y.Z.exe.blockmap`, `latest.yml`, and `RyuuDM-X.Y.Z-portable.exe`.
5. Commit the version change, then create and push a tag for that version.
6. Create a GitHub release for the tag. Do not save it as a draft or mark it as a prerelease.
7. Upload `RyuuDM-Setup-X.Y.Z.exe`, `RyuuDM-Setup-X.Y.Z.exe.blockmap`, `latest.yml`, and `RyuuDM-X.Y.Z-portable.exe` to the release, then publish it.
8. Open `https://github.com/momons2x/ryuuDM/releases/latest/download/latest.yml` and confirm it returns the new version.

Starting with `v0.6.0`, every release must include `latest.yml` for in-app updates to work.

## Import links

Paste one link per line in the add box. RyuuDM accepts Ryuugames game pages and direct links from supported mirror hosts, including mega.nz, mediafire.com, pixeldrain.com, buzzheavier.com, vikingfile.com, and datanodes.to. Each new link becomes its own download. Links already in the queue are skipped, including duplicate lines from the same paste.

## Troubleshooting

If the catalog does not load, check your connection first. Some networks block the library site through DNS or SNI filtering. Open Settings, then Network, and try Built-in bypass, which stays on this computer. If you already run a proxy such as Tor (`socks5h://127.0.0.1:9050`) or Cloudflare WARP (`http://127.0.0.1:40000`), choose Custom proxy and paste the address.

Mirror downloads stay direct by default. Turn on Apply to mirror downloads only if a mirror is also blocked, since a slow proxy will slow large files down too.

Logs live in `%APPDATA%\ryuudm\logs\app.log`. Open the folder from Settings, then Open logs. The queue, Library, and settings are in `%APPDATA%\ryuudm`. Writes are atomic, and RyuuDM backs up data files before schema migrations. If a data file is corrupt, it recovers from the newest valid backup.

If a mirror is dead, the queue skips it and tries the next host in your priority list. For a Ryuugames game page, RyuuDM then tries the other sources enabled in Settings unless you turned them all off. If every source fails, open the failed row to see each failed attempt and which source it came from. Use Retry all to start the source chain over, Retry this host to try one Ryuugames mirror again, or Find source to choose another page yourself. Error details hide query tokens from links.

If Kimochi opens a verification window, finish the check in that window and wait for the download link. Closing the window cancels that Kimochi attempt, and you can retry later.

## Privacy

RyuuDM has no accounts and no telemetry. It requests the library site, the mirror hosts you download from, and the other source sites when fallback or Find another source runs. Queue, settings, and logs stay on your computer.

The built-in bypass runs inside the app on `127.0.0.1` and does not send your traffic through a third-party server. A custom proxy does route your catalog traffic through the proxy you choose, so use one you control and trust.

## About the library

RyuuDM is an unofficial front end. The catalog, covers, game pages, other-source pages, and mirror files belong to the library and the hosts it links to. It is not affiliated with the library or the other download sources. Respect their terms and the law where you live.

## License

MIT. See [LICENSE](LICENSE).
