# Shoo for YouTube

Shoo for YouTube is a free, open-source Chrome extension that blocks the YouTube channels you pick, in search results, next to the player, in comments under videos, and in the Shorts feed. It also hides videos by words in their title, lets you keep chosen channels from being hidden by words, and imports BlockTube and Channel Blocker lists.

It makes no network requests and never pauses, mutes or seeks a video: it hides cards and comments on the page, adds its own button, and in the Shorts feed presses YouTube's own Next button to skip a Short from a channel on your list. YouTube's ad-blocker warning usually appears when an extension blocks requests or rewrites the data YouTube sends, and Shoo does neither.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/pcihlbcfalicbiclgcfndjhigpeffbcl) · GPL-3.0 · Chrome only for now

Status, 2026-12-07: automated end-to-end tests run in a signed-out browser, on live YouTube and on saved copies of its pages, including a check that the extension sends no network requests. Last full run: 2026-11-17. Signed-in pages and video playback are checked by hand: Subscriptions on 2026-11-17, 2026-11-24 and 2026-12-07, playback after hiding on 2026-11-17, Home not yet.

## What it does

- Hover a video in search results or next to the player and press ⊘. Every video, playlist card, and mix card from that channel is hidden on the page at once, and stays hidden on later pages. Playlists and mixes you open are the exception: Shoo leaves them as they are, on the playlist page and in their list next to the player. Videos from that channel can still show up and play there. The slot shows "Shoo hid videos from <channel>" and Undo.
- Home and Subscriptions: the automated tests press ⊘ on saved copies of both grids and on the live /podcasts page.
- On a watch page or a channel page, "Hide this channel's videos" sits next to Subscribe. The video keeps playing.
- Words: add plain words or phrases. They match video, playlist and mix titles (and optionally comments under videos, if you turn on the checkbox in the Words section; not in the Shorts feed). A word also hides longer words that start with it (alpha hides alphas). Words of 3 letters or fewer match whole words only (AI hides AI tools, not air). Put quotes around a word or phrase for whole-word matching (`"news"` won't hide newsletter), or `*` at an edge (`*ball` finds football, `gta*` finds GTA6). Shoo handles straight and curly apostrophes together. No regex. You can also set a word to expire automatically after 7 or 30 days (useful for spoilers). Use "Check a title" on the list page to see which word hides a title.
- "Words don't hide these channels": add channels you want to keep even when a word matches their title (up front on the list page, or from a word-hidden card under "Show hidden on this page").
- Comments under videos: Shoo hides comments from channels on your list whose @handle it knows (a top-level comment hides its whole thread; a reply hides only that reply). You can also opt in on the list page to hide comments that contain words from your word list (respecting "Words don't hide these channels"). Hover a comment and press ⊘ after the @handle to hide that channel's comments and videos and skip its Shorts.
- Shorts feed: Shoo skips Shorts from channels on your list whose @handle it knows by pressing YouTube's own Next button, with a short notice. You can also click ⊘ right next to the @handle on a Short to hide its channel and skip it with Undo. When you open Shoo's popup on `/shorts/`, it lists channels skipped in this Shorts session so you can stop hiding one right there. Shoo never skips a Short you opened yourself, and it stops after 3 skips in a row so it never loops. You may see and hear a Short for a moment before Shoo skips it.
- Collabs ("A and B"): hidden if any channel whose name YouTube shows matches.
- In the popup, "Show hidden on this page" brings hidden videos and comments back dimmed, each with its reason and a button that takes that channel or word off your list (keeps a channel from being hidden by words, or saves a channel's `@handle` in one click for entries added by name only).
- Import from BlockTube (`blocktube_backup.json`), Channel Blocker (`.save`), a plain list, or Shoo's own export. A plain list has one `@handle`, channel ID, `youtube.com/@handle` or `youtube.com/channel/UC…` link, or name per line; other YouTube links, such as video links, are skipped. Simple BlockTube title regex patterns are turned into words; Channel Blocker channel exceptions become channels words don't hide; BlockTube settings that Shoo doesn't have are listed clearly. Imports always merge. "Undo import" takes back only that import: the channels, words and exceptions it added, and the names, @handles or IDs it filled into channels you already had. What you added since stays.
- If YouTube changes its pages so that Shoo can't tell channels apart (in search, Subscriptions, Home, next to the player, comments, or the Shorts feed), or a hidden channel shows up again, the toolbar icon shows "!".

## What it can't do

- Next to the player and in collabs, YouTube shows only a channel's name, not a link. There Shoo compares names: it may also hide another channel with the same name, and it misses a renamed channel until it sees it in search. Name-only entries aren't matched in comments or the Shorts feed until Shoo knows their @handle: use "Find on YouTube" next to the entry on the list page (then click "This is the channel" on its page), or click "Save @handle" on a dimmed card in "Show hidden on this page".
- The Shorts shelf in search shows only titles, so only words work there.
- Channels with an ID but no name or @handle are matched where YouTube shows channel IDs (hashtag pages, a few search cards) until Shoo sees their page. To teach it sooner, open the channel from Shoo's list page: on the channel's page Shoo learns its name and @handle.
- Comments are hidden only under videos (not under Shorts, in community posts or in live chat): by channel @handle, and optionally by your word list when turned on in the Words section. In the Shorts feed, Shoo skips only channels with an @handle, never skips a Short you opened yourself, stops after 3 skips in a row, and doesn't skip Shorts by title words; you may see and hear a Short for a moment before it skips. It doesn't hide single videos, and it doesn't detect AI videos.
- In video grids, such as Home, Subscriptions and the grid some people get next to the player, ⊘ goes under the channel avatar (including collab avatar stacks and premiere cards), after the channel name, or under the video's text when there is clear space below the card. In the list next to the player, ⊘ goes under the video's text, below the views and date, away from YouTube's ⋮ menu; without room there, after the channel name. If no spot has room (for example in a carousel that clips below its row), that video has no ⊘. Open the video or channel and use "Hide this channel's videos" next to Subscribe instead.

## Known issues

- Resolved in 0.1.1, in the Chrome Web Store as of 2026-12-08. On Subscriptions, one of three clicks on ⊘ in a hand check on 2026-11-24 opened the video instead of hiding the channel; the next two clicks worked. The likely cause: when a card had no room after the channel name, ⊘ went to the thumbnail corner, where YouTube's hover preview can cover it. Version 0.1.1 never puts ⊘ there. That build was checked by hand on Subscriptions while signed in on 2026-12-07. Both clicks on ⊘, one during the hover preview, hid the channel without opening the video, and Undo brought it back.

## Privacy

The list stays in Chrome's local storage on your device. The extension makes no network requests and has no analytics. It reads the page's HTML: links, names and titles, plus the channel ID tag on a channel page. In the Shorts feed it also reads the channel link in a Short's closed description panel. It never reads the data YouTube's scripts load, changes network responses, or pauses, mutes or seeks a video. Permissions: `storage` and `https://www.youtube.com/*`. See [PRIVACY.md](PRIVACY.md).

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
