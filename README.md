# LongTail Alerts

**Price, liquidity and holder alerts for any Solana token — on your phone, where alerts actually matter.**

A native Android app (Expo + React Native, scaffolded from `npx solana-mobile@latest create`) for the Long Tail: Seeker Mobile Apps track. Connect your Solana wallet with Mobile Wallet Adapter, sign once to activate alerts, then watch any of CoinGecko's 51M+ tokens: price above/below, liquidity falling below a level, or holder count crossing a level. A background checker polls every ~15 minutes (the Android minimum) and fires a **local push notification** the moment an alert triggers — no swaps, no trading, no auto-buy, read-only on your funds.

- **Live app (APK):** GitHub release — see [Releases](https://github.com/agungvg/longtail-alerts/releases)
- **Current release: v1.0.1** ([download](https://github.com/agungvg/longtail-alerts/releases/download/v1.0.1/app-release.apk), versionCode 2) — notification banner fix: alerts now go through a HIGH-importance Android channel so Test notification pops a banner over the app; token search no longer flips to "not found" on a stale response; Check now reports vanished tokens ("N token(s) no longer listed") instead of silent "0 triggered".
- **Demo video (≤3 min):** _link added after recording_
- **CoinGecko data proxy:** https://longtail-alerts-proxy.vercel.app (source in [`proxy/`](proxy) — the CoinGecko API key lives on the server only, never in the APK)

## How it works

1. **Connect** your wallet (Mobile Wallet Adapter / Seeker Connect) on the Wallet tab.
2. **Sign to activate** — one message signature binds your wallet + a timestamp to alert activation. No transaction, no fee, no funds move.
3. **Search** any token by name, symbol or mint address (CoinGecko search via the proxy).
4. **Create an alert** — four types:
   - Price above a level
   - Price below a level
   - Liquidity (total reserve) below a level
   - Holders above a count
5. **Get notified** — the background checker re-evaluates every ~15 minutes and fires a local notification on trigger. **Check now** evaluates immediately; **Test notification** fires a sample notification so you can confirm notifications work.
6. **Triggered alerts** stay in the history list with the value that triggered them.

## How CoinGecko API is used

CoinGecko data is core — every price, reserve and holder number in the app comes from it. The app never calls CoinGecko directly and ships **no API key**: all calls go through a small Vercel proxy (`proxy/`, `https://longtail-alerts-proxy.vercel.app`) that holds the key server-side and allowlists only the endpoints the app needs:

- `GET /api/search?q=` — token search (name / symbol / mint address)
- `GET /api/token?address=` — live price, 24h change, FDV, market cap, total reserve, volume, top pool
- `GET /api/check?addresses=` — batch re-check of all active alerts in one call
- `GET /api/token-info?address=` — holder count, top-10 distribution, mint/freeze authority, honeypot flag (Pro token info)

Attribution "Market data: CoinGecko / GeckoTerminal" is on every screen, with a fetched-at timestamp on token detail. Honest limits, shown in the UI instead of guessed: holder alerts are **disabled** while the Pro key is not configured on the proxy (`/api/token-info` answers 503 and the app says so); the background checker runs at most every ~15 minutes (the Android minimum), so a fast pump can pass before a check fires — "Check now" is the instant path.

## How Solana Mobile is used

- Built from the Solana Mobile scaffold (`npx solana-mobile@latest create`, Expo 58 / React Native 0.88).
- **Mobile Wallet Adapter** (`@solana/kit` + `@wallet-ui/react-native-kit`): connect / disconnect, read balance and recent activity, sign the activation message.
- **Sign-to-activate**: `executeWalletSignMessage` signs a message binding the wallet address + timestamp; the signature is stored locally (MMKV) as proof of activation. Alerts are one-shot: a triggered alert deactivates itself.
- Works on mainnet (token data) — the wallet flow itself needs no funds: activation is a message signature, not a transaction.
- Seeker-ready: shows the connected wallet's primary `.skr` domain and a "Seeker verified" badge when it holds a Seeker Genesis Token (from the template).

## Setup

```bash
npm install
```

### Run the release build (what judges install)

The APK is built by GitHub Actions (`.github/workflows/android.yml`, `assembleRelease`, signed with a release keystore stored in GitHub Actions secrets) — download it from [Releases](https://github.com/agungvg/longtail-alerts/releases) and install it on any Android 8+ device or emulator. No dev server needed: the release build bundles the JS, so the app opens straight to the home screen.

### Run from source (development build)

```bash
npm run android
```

This builds a development client; start the Metro dev server with `npx expo start` and connect from the app's dev launcher. Development builds are **not** the submitted artifact — judges should install the release APK.

### The proxy (optional — the hosted one already works)

```bash
cd proxy
npm install
# set COINGECKO_API_KEY to enable Pro search + holder data
vercel deploy
```

Without `COINGECKO_API_KEY` the proxy still works in keyless mode (established coins in search, live prices/reserves via GeckoTerminal) and holder alerts stay honestly disabled.

## Project structure

```
src/app/(alerts)/        Alerts tab: list, new-alert flow, history
src/app/(wallet)/        Wallet tab: connect, balance, activity
src/app/tools/           Wallet tools (sign message, sign-in, sign-and-send)
src/features/alerts/     Alert store (MMKV), proxy client, background checker,
                         notifications, activation card, new-alert UI
src/features/wallet/     MWA connect / sign / balance / .skr + SGT badge
plugins/with-release-signing.js   Release signing config (MYAPP_UPLOAD_* props)
proxy/                   Vercel serverless proxy for CoinGecko (key server-side)
```

## Screenshots

Verified on device 2026-12-06 — Appetize (Pixel 7 / Android 13, release build v1.0.0) for launch + design, and Lyso's own Android phone (~20:14 WIB) for the wallet flow. PNGs below are frames from the phone-test screen recording (1080×1920):

![Sign to activate](docs/screenshots/phone-test-0s.png)
1. **Sign to activate** — the wallet sign dialog ("LongTail Alerts activation", wallet `72iPStsNn4h9jMpNGqYYP1tTFqx9Epx3IhhUBsgjU3XG`); confirming shows "Alerts activated".

![Home, one alert active](docs/screenshots/phone-test-25s.png)
2. **Alerts (home)** — "Alerts active, Wallet 72iPS…jU3XG · signed just now", Check now + Test notification enabled, QC alert "price rises to $0.0002" Active.

![Home, two alerts active](docs/screenshots/phone-test-45s.png)
3. **Alerts (home), two alerts** — "QC price falls to $0.000085" and "QC price rises to $0.0002", both Active with Pause/Delete.

Second phone test, 2026-12-07 ~08:27 WIB (Anthropic token, fresh activation):

![Home, two tight Anthropic alerts](docs/screenshots/phone-test2-50s.png)
4. **Alerts (home), two tight alerts** — "Anthropic price falls to $0.00000157" and "price rises to $0.00000159" (live $0.00000158), both Active.

![Check now result](docs/screenshots/phone-test2-60s.png)
5. **Check now result** — "Checked 1 token — 0 triggered", each alert updated with "last price $0.00000158 · last liquidity $1.2K".

What each screen shows (also verified in the Appetize session):

1. **Alerts (home)** — the real home screen, no dev launcher. Alerts tab with the lime LongTail accent (lime primary button with dark text, lime active tab), empty state with a centered bell icon and honest copy about the ~15-minute checker cadence.
2. **Wallet** — Connect button (Mobile Wallet Adapter) plus a "Devnet" label; balance and activity appear after connecting.
3. **New alert** — token search (name / symbol / mint), token detail as a 2-column stat grid (price / 24h, liquidity / 24h volume), threshold form with a real label per alert type.
4. **Triggered alert** — status as a soft pill (emerald/amber), history entry with the value that triggered it.

Design: one lime accent system (`#8DC63F` fill + `#1A2E05` dark text, 7.16:1; light-mode accent text `#4D7C0F`, 4.99:1), 4px spacing scale, tabular numerals on prices and balances.

## License

MIT
