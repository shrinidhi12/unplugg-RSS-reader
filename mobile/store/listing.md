# Store listing

Draft text for both stores. Apple's limits: name and subtitle 30 characters, promotional text 170, keywords 100. Google's: name 30, short description 80.

**Name:** Unplugg Feeds
**Subtitle (Apple):** Catch up, then log off
**Short description (Google):** Follow the stuff you care about, read it once a day, then go outside.
**Category:** News
**Keywords (Apple):** rss,reader,news,newsletter,podcast,digest,focus,attention,feed,calm,opml,atom
**Privacy policy:** https://unplugg-feeds.netlify.app/#privacy
**Support:** https://github.com/shrinidhi12/unplugg-RSS-reader/issues

## Description

Get your attention back.

Tell Unplugg Feeds who you like reading, and it makes you one short brief a day. Read it, then get on with your life. When you hit the end, that's really the end.

- Pick from well-known sources, or follow one writer, topic, podcast or newsletter
- Bring who you follow from Instagram, TikTok, X, Bluesky or another RSS reader
- Read stories and listen to podcasts right in the app
- Get a nudge once a day, whenever suits you
- Following too much? It'll help you cut down
- Use it on your phone and computer with a private link

It's free, there are no ads, and you don't need an account. It's open source too, so you can look under the hood.

## Notes for Apple's reviewer

No sign-in is needed. Tap "I'm new to RSS", then "Build from scratch", choose three sources and tap "Make my brief".

The app is more than a website: it schedules a daily reminder on the device, keeps the brief and saved stories for reading offline, plays podcasts with the screen locked, reads exported files and screenshots on the device, and shares through the system share sheet. Stories come from publishers' public feeds, with the source named and a link to the original.

## Privacy answers

Check these against each store's current form before submitting. They describe version 0.8.0 with sync and email included.

| Data | Collected? | Why | Linked to the person? |
| --- | --- | --- | --- |
| Email address | Only if they turn on the daily email | App functionality | Yes |
| List of sources (daily email) | Only with the daily email | App functionality | Yes, stored next to the email address |
| Newsletters sent to a private address | Only if they turn that on | App functionality | Yes, treat as linked. Our copy is encrypted with the reader's key, but the mail service keeps the original for a time |
| Synced list, saved stories and reading counts | Only with sync, encrypted on the device | App functionality | We can't read it |
| Location, contacts, identifiers, ads data, crash data | No | | |

- Tracking: none.
- Data is encrypted in transit: yes.
- People can ask for deletion: yes, in the app under Sources, "Delete everything", "Stop the emails", "Turn off this address" and "Delete the synced copy".
- Encryption (Apple's export question): the app uses HTTPS and the standard encryption built into the operating system. Whoever submits it has to confirm that answer.
- Age rating: news from sources people choose, and links to publishers' sites. Answer the web access and news questions accordingly.

## Still needed

Screenshots from real builds, and a support email address if either store asks for one.
