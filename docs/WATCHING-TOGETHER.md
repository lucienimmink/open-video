# Watching together

[← README](../README.md)

While a video plays, press T (or the button in the control bar) and send someone the link. They see and hear what you play, live, until you stop sharing or close the app; you control the video, they have their own volume. The next video in the playlist follows by itself.

- **Up to four viewers.** Anyone with the link can take a place, so only share it with the people it's for.
- **They see** the name of the video, how far it is, when it's paused, and its subtitles, which they can hide or style for themselves.
- **A lost connection** is made again by itself, for a minute and a half.
- **The video goes from your browser to theirs** (WebRTC, encrypted) and isn't stored anywhere. It's compressed again on the way, and takes up to 8 Mbit/s of your upload for one viewer, and 12 Mbit/s for all of them together.
- **The browsers find each other** through a small mailbox on the site's server, with messages it can't read: the key is the part of the link after the `#`, which isn't sent to the server. Cloudflare's STUN server tells each browser its address on the internet. You and your viewers can find out each other's IP address.
- **Use the same version** on both sides: the bottom of the start screen shows when the app was built. Click that line to get the newest version.
- **Some networks don't allow a direct connection**, such as those of some companies and mobile providers. The video can then go through a relay server (TURN), if the site has one and you sign in when you share. Without an account, choose Skip: then only direct connections work. Your viewers don't need an account. See [Relay server](#relay-server-turn). The relay server can't see the video, which is encrypted between the browsers. It gets at most 5 Mbit/s per viewer, about 5 GB for a two-hour film, as these servers usually have a traffic limit. The invitation shows how many viewers are connected this way.
- **Sharing needs Chrome or Edge.** Watching along works in Firefox too; it hasn't been tested in Safari yet. Video from another site can only be shared if that site allows it (CORS).

## Server for watching together

Watching together uses four [Netlify Functions](https://docs.netlify.com/build/functions/overview/) in `netlify/functions/`, which Netlify deploys by itself: the mailbox where browsers leave messages for each other, kept in [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/), a daily clean-up, the list of servers that help browsers connect, and signing in to use the relay server. While someone shares, the app looks in the mailbox every 1.5 seconds, and after five minutes every 5 seconds; each time counts as a function call. The dev server, `pnpm preview` and the tests run the same code with the messages in memory (see `vite.config.js`).

## Relay server (TURN)

For viewers whose network doesn't allow a direct connection, set up a TURN server with environment variables in Netlify (scope: Functions), and deploy again. Without one, only direct connections work. Its traffic can cost money, so only one account can use it:

| Variable        | Value                                               |
| --------------- | --------------------------------------------------- |
| `USER_NAME`     | The user name                                       |
| `USER_PASSWORD` | The hash of the password, never the password itself |

`pnpm hash-password` asks for a password of at least 12 characters and prints its hash, which starts with `scrypt:`. **Without these two variables nobody can use the relay server.** Signing in lasts 30 days, in a cookie the page can't read; a new password signs everyone out. The account's viewers can use the relay server without an account: the app gives them its password through the encrypted invitation.

With [Cloudflare's TURN service](https://developers.cloudflare.com/realtime/turn/), create a TURN key in its dashboard, under **Realtime** > **TURN Server**:

| Variable             | Value                             |
| -------------------- | --------------------------------- |
| `TURN_KEY_ID`        | The key's ID                      |
| `TURN_KEY_API_TOKEN` | The key's secret, shown only once |

The secret stays on the server. The function `/api/ice` uses it to get a user name and password that work for six hours, for each viewer who joins an account's video.

With another TURN server, which is used when the variables above aren't set:

| Variable          | Value                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `TURN_URLS`       | The `turn:` and `turns:` addresses, with commas between them. Include one with `turns:` on port 443 for strict networks. |
| `TURN_USERNAME`   | The user name                                                                                                            |
| `TURN_CREDENTIAL` | The password                                                                                                             |

Browsers need this password to connect, so **your viewers can find it**: use a TURN account for this app only, with a traffic limit.

For local use, put the variables in a `.env` file, which Git ignores.

To check the TURN server, open the app with `?relay`, share a video and sign in: everything then goes through it, and the invitation says "1 person is watching along (1 through the relay server)" once someone watches. If the server refuses the user name or password, or can't be reached, a message says so; for Cloudflare, the reason is in the log of the function `ice` in Netlify.
