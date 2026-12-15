# Privacy: Shoo for YouTube

Shoo sends nothing to anyone. What it keeps, it keeps in Chrome on your device.

- Your list of hidden channels, hidden words, and channels that words don't hide is saved in Chrome's local extension storage (`chrome.storage.local`) on your device. It is not synced and not uploaded. A channel entry holds the channel's name, @handle and channel ID, whichever are known, and when and how it was added.
- When Shoo sees a channel from your list by its @handle or ID, it updates that entry on its own, so the entry still matches after a rename. This happens on a video card that links to the channel (not on collabs) and on the channel's own page, or when you press "This is the channel" for a channel added by name only. Shoo writes the channel's current name into the entry and adds the @handle or ID if it is missing. A card with one @handle link and one ID link fills in both. Shoo doesn't update entries from comments or the Shorts feed. Nothing else from the page goes into your list: no video titles, no page addresses, no watch history.
- For each open tab, Shoo keeps the state of its "!" badge in Chrome's session extension storage (`chrome.storage.session`). That is the page type (for example search or a video page), where its check failed, and when it checked. This is dropped when the tab reloads or closes, and Chrome clears it when the browser closes.
- The extension makes no network requests: no analytics, no remote configuration, no filter lists from the internet.
- On youtube.com it reads the page itself: links, channel names and video titles, to decide what to hide. On a channel page it also reads the channel's ID from the page's HTML (the `<meta itemprop="identifier">` tag). That ID isn't shown on screen. In the Shorts feed, Shoo also reads the channel link from a Short's description panel. YouTube keeps that panel in the page while it's closed, so the link isn't on screen. It's part of the page's HTML, like the channel ID tag. Shoo reads it because the channel name shown on a Short can lag about a second behind the video. Under a video it reads each comment's author link, to hide comments from channels on your list. Shoo doesn't read the data YouTube's scripts load (such as `ytInitialData`), change network responses, or pause, mute or seek a video. In the Shorts feed it presses YouTube's own Next button to skip a Short from a channel on your list.
- Export writes a file only when you press Export. Import reads only the file or text you give it.
- When you remove Shoo, Chrome deletes your list with it, so export the list first if you might want it back. Chrome then opens a short page that asks what went wrong. It is on Shoo's website, hosted on GitHub Pages. Its address is the same for everyone and carries nothing about you or your list. The page loads no analytics and nothing from other sites. GitHub sees the visit, as any web host does.
- "Report a problem" in the menu and at the bottom of the "Hidden channels and words" page opens a Google Form. Its link already carries four values Shoo fills in:
  - Shoo's version;
  - your browser's name and version, and Chrome's language;
  - the type of page you were on, for example search, a video page, Home, Shorts, or Shoo's list page;
  - where Shoo found a problem, if it found one: search results, Subscriptions, Home, next to the player, the Shorts feed, or comments under videos.

  The fifth field is what you write. The form doesn't ask for your email. Shoo sends none of this itself. Opening the form loads Google's page with those four values in its address, and your report is saved only when you press Submit. Google's privacy policy applies to the form.

Permissions: `storage` (to keep your list) and `https://www.youtube.com/*`. The YouTube access lets Shoo hide videos and comments on YouTube, press YouTube's Next button in the Shorts feed, and let the menu check that the current tab is YouTube. It also lets the welcome page find YouTube tabs you opened before installing Shoo and reload them when you press its button. Shoo doesn't store or send the addresses or titles of your tabs.

Shoo's use of information read from YouTube pages stays strictly on your device to perform its single purpose of hiding chosen channels and title words, in line with the Chrome Web Store User Data Privacy Limited Use requirements.
