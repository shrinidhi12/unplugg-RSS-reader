# Unplugg Feeds

Try it: https://unplugg-feeds.netlify.app

Get your attention back. Visitors choose the sources that matter, read one short brief a day, then log off. They tap from a ready-made list or bring over who they follow with the official Instagram, TikTok or X export, or a Bluesky name, and the site finds each source's own feed.

The brief is made once a day with fixed rules in `public/brief.js`, not AI: stories several sources cover, then must-reads, then sources that rarely post, then the top post from each of the others.

A static site plus one Netlify function. Visitors need no account and install nothing.

## Put it on Netlify

Deploy this folder. `netlify.toml` holds all the settings, and there is no build command and no key to set.

To preview it on your own computer, run `node dev.js` and open http://localhost:4321.

## How it works

1. Visitors tap names from a ready-made list, type or paste names, add screenshots of their Following list, or drop in a data export. Screenshots and exports are read in the browser.
2. The browser looks the names up on [Wikidata](https://www.wikidata.org), which records the social media names and websites of organizations and public figures.
   They can also follow one writer or one beat at a publication, or an email newsletter, by pasting a link to any issue (Buttondown, Substack, Ghost and others). The address patterns are in `public/follow.js`, and adding a publication takes one line.
3. The Netlify function looks for a working feed on each organization's website, then Bluesky and Mastodon. It opens each feed to confirm it works and prefers one with a post in the last 45 days. Results are cached, so popular feeds are fetched once for everyone.
4. Visitors choose what to keep, then read it on the site, copy a link that holds their whole list, or download an OPML file for another RSS reader.

## Privacy

- Screenshots, exports and the list of names never reach this site's server. Names go from the browser to Wikidata, and a Bluesky name goes from the browser to Bluesky. The one exception is the optional "Look for their websites" button, which sends the unmatched names to the server to try addresses such as name.com.
- The server does see which feeds are requested. The code saves nothing about visitors.
- Sources are saved in the visitor's browser. The link puts them after the #, which browsers do not send to servers.

## Sync

Optional, with no account. The page makes a random secret and derives two keys from it: one finds the copy on the server (Netlify Blobs), the other encrypts it in the browser with AES-GCM and is never sent. The secret lives in a private link or QR code. Changes from two devices are merged in `public/merge.js`. Whoever hosts the site cannot read or recover anyone's list.

## Email (optional)

Two features need a mail service and stay hidden without one: a private address for newsletters that only exist as email, and a daily email of the brief. They use [Resend](https://resend.com). Set these where the site is hosted, then deploy again:

- `MAIL_DOMAIN`: a subdomain used only for this, such as `mail.example.org`, verified in Resend for sending and receiving
- `RESEND_API_KEY`: a Resend key with full access, since a sending-only key can't read incoming mail
- `RESEND_WEBHOOK_SECRET`: from a Resend webhook for `email.received` that points to `https://your-site/api/mail-in`

`MAIL_BOXES` (50) and `DIGEST_MAX` (40) cap how many people can use each, so a free mail plan isn't used up. Letters are encrypted with the reader's own key on arrival. The daily email needs the address and source list in readable form.

To try both without a mail service, run `FAKE_MAIL=1 node dev.js`, post a letter as JSON to `/dev/letter` and see sent mail at `/dev/sent`.

## Next up

1. Turn on email: private addresses for email-only newsletters, and the daily brief by email. Both are built and wait for a mail service, as described above.

## Limits

- Friends, most creators and small businesses have no feed to find.
- Some large sites publish no RSS feed or block automated readers, so their Bluesky feed is used instead, or none is found.
- There is no video, on purpose. YouTube feeds and posts that are only a video are left out. Podcasts play in the app.
- Wikidata does not list every account. A visitor can paste a website address instead.
- Safari can clear a site's saved data after about a week without a visit, so visitors should keep the link.
- The function allows 400 requests a minute from one address.

Tests: `npm test`. License: MIT. Screenshot reading uses Tesseract.js (Apache 2.0) in `public/ocr`.
