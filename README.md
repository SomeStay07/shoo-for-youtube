# Shoo for YouTube

Shoo for YouTube is a free, open-source Chrome extension that blocks the YouTube channels you pick, in search results and next to the player. It also hides videos by words in their title, and it imports BlockTube and Channel Blocker lists.

It makes no network requests and doesn't touch the player: it hides cards on the page and adds its own button. YouTube's ad-blocker warning usually appears when an extension blocks requests or rewrites the data YouTube sends, and Shoo does neither.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/pcihlbcfalicbiclgcfndjhigpeffbcl) · GPL-3.0 · Chrome only for now

Status, 2026-12-07: automated end-to-end tests run in a signed-out browser, on live YouTube and on saved copies of its pages, including a check that the extension sends no network requests. Last full run: 2026-11-17. Signed-in pages and video playback are checked by hand: Subscriptions on 2026-11-17, 2026-11-24 and 2026-12-07, playback after hiding on 2026-11-17, Home not yet.

## What it does

- Hover a video in search results or next to the player and press ⊘. Every video from that channel is hidden on the page at once, and stays hidden on later pages. Playlists and mixes you open are the exception: Shoo leaves them as they are, on the playlist page and in their list next to the player. Videos from that channel can still show up and play there. The slot shows "Shoo hid videos from <channel>" and Undo.
- Home and Subscriptions: the automated tests press ⊘ on saved copies of both grids and on the live /podcasts page.
- On a watch page or a channel page, "Hide this channel's videos" sits next to Subscribe. The video keeps playing.
- Words: add plain words or phrases. They are matched against video titles only. A word also hides longer words that start with it ("alpha" hides "alphas"). Words of 3 letters or fewer match whole words only ("AI" hides "AI tools", not "air"). No regex.
- Collabs ("A and B"): hidden if any channel whose name YouTube shows matches.
- In the popup, "Show hidden on this page" brings the hidden videos back dimmed, each with its reason and a button that takes that channel or word off your list.
- Import from BlockTube (`blocktube_backup.json`), Channel Blocker (`.save`), a plain list, or Shoo's own export. A plain list has one `@handle`, channel ID, `youtube.com/@handle` or `youtube.com/channel/UC…` link, or name per line; other YouTube links, such as video links, are skipped. Imports always merge. "Undo import" takes back only that import: the channels and words it added, and the names, @handles or IDs it filled into channels you already had. What you added since stays.
- If YouTube changes its pages so that Shoo can't tell channels apart, or a hidden channel shows up again, the toolbar icon shows "!".

## What it can't do

- Next to the player and in collabs, YouTube shows only a channel's name, not a link. There Shoo compares names: it may also hide another channel with the same name, and it misses a renamed channel until it sees it in search.
- The Shorts shelf in search shows only titles, so only words work there.
- Channels with an ID but no name are matched where YouTube shows channel IDs (hashtag pages, a few search cards) until Shoo sees their name. To teach it sooner, open the channel from Shoo's list page: on the channel's page Shoo learns its name.
- It doesn't hide comments, Shorts in the Shorts player, or single videos. It doesn't detect AI videos.
- In video grids, such as Home, Subscriptions and the grid some people get next to the player, ⊘ goes under the channel avatar or after the channel name. In the list next to the player, ⊘ goes under the video's text, below the views and date, away from YouTube's ⋮ menu. Without room there, it goes after the channel name. If neither spot has room, that video has no ⊘. This happens more in a narrow window: at 1000 px wide, 4 of 5 videos on /podcasts had none (2026-12-07). In Home and Subscriptions, videos by two or more channels and upcoming premieres with a reminder button have no ⊘ either. Open the channel and use "Hide this channel's videos" next to Subscribe instead.

## Known issues

- Resolved in 0.1.1, in the Chrome Web Store as of 2026-12-08. On Subscriptions, one of three clicks on ⊘ in a hand check on 2026-11-24 opened the video instead of hiding the channel; the next two clicks worked. The likely cause: when a card had no room after the channel name, ⊘ went to the thumbnail corner, where YouTube's hover preview can cover it. Version 0.1.1 never puts ⊘ there. That build was checked by hand on Subscriptions while signed in on 2026-12-07. Both clicks on ⊘, one during the hover preview, hid the channel without opening the video, and Undo brought it back.

## Privacy

The list stays in Chrome's local storage on your device. The extension makes no network requests and has no analytics. It reads the page's HTML: links, names and titles, plus the channel ID tag on a channel page. It never touches the data YouTube's scripts load, network responses or the player. Permissions: `storage` and `https://www.youtube.com/*`. See [PRIVACY.md](PRIVACY.md).

## Develop

```
npm install
npm test          # logic, locales, manifest, store limits
npm run build     # dist/chrome (load unpacked) + dist/shoo-chrome-<version>.zip
npm run e2e       # live YouTube in Chrome for Testing, signed out
```

YouTube refuses playback in automation, so checks that need a playing video are reported as NOT TESTABLE and are done by hand.

## License

GPL-3.0. See [LICENSE](LICENSE).
