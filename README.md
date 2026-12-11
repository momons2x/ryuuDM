# RyuuDM

A desktop window into a large visual novel library, with a download queue that does the mirror hunting.

The library is a maze of covers, tags, and pages that hide their files behind a knot of mirrors. RyuuDM pulls the useful parts into one place: shelves you can scan, filters that narrow the stack, and a queue that keeps working while you browse.

## What it does

- **Home.** A featured mosaic, New English releases, Latest updates, and a row of popular tags. Open a cover for the game page, or add a release straight from the list.
- **Library.** Search by title or code. Narrow by Japanese, English, or machine translation. Stack tags with Match all or Match any, set a minimum view count, sort, and page through the results. Blacklist tags you never want to see, and those games stay out of the library and home page.
- **Queue.** Add a game from the library or paste a supported game page. RyuuDM reads the page, ranks the mirrors by your host priority, and queues the first working file. Dead mirrors are skipped. Paused transfers keep their place and resume later.
- **Settings.** Choose the download folder, reorder the mirror hosts, and manage your blacklisted tags.

## Run it

### Portable

Download the latest Windows release from [Releases](https://github.com/momons2x/ryuuDM/releases/latest), extract the zip, and run `RyuuDM.exe`.

Windows 10 or 11, 64-bit. The app needs an internet connection and the system `curl`. Queue and settings live in `%APPDATA%\ryuudm`.

### From source

```
npm install
npm start
```

Node.js and npm are required.

## A note on the library

RyuuDM is a front end. The catalog, covers, game pages, and mirror files belong to the library it reads. Keep the library reachable; when it is not, the app says so and offers a retry.

## License

MIT. See [LICENSE](LICENSE).
