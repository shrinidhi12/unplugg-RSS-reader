# iPhone and Android apps

The apps carry the same pages as the website, built with [Capacitor](https://capacitorjs.com), so yesterday's brief opens without a connection. They add a daily reminder and the phone's share sheet. Feeds come from the website's server.

`npm ci && npm run sync` copies the site in. Then open `android/` in Android Studio or `ios/App/App.xcodeproj` in Xcode. Needs Node 24.

## Test builds

Every change to `main` runs [Phone apps](../.github/workflows/apps.yml). It leaves an Android file you can install, and a picture of the iPhone app running in the simulator.

## Store builds

Run [Store builds](../.github/workflows/release.yml) by hand from the Actions tab. Add these under Settings, Secrets and variables, Actions:

| Secret | Where it comes from |
| --- | --- |
| `APPLE_API_KEY` | App Store Connect, Users and Access, Integrations: the text of the `.p8` file, Admin role |
| `APPLE_KEY_ID`, `APPLE_ISSUER_ID` | The same page |
| `APPLE_TEAM_ID` | developer.apple.com, Membership details |
| `ANDROID_KEYSTORE_BASE64` | Your upload key file, as base64 |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` | Chosen when you made the key |

Create the app record (`me.unplugg.feeds`) in each store first. The iPhone build goes straight to TestFlight. Download the Android file and upload it in Play Console. Keep the upload key and its password somewhere safe.

Store text and privacy answers are in [store/listing.md](store/listing.md).
