# Karya for Android (Trusted Web Activity)

A small Android app that opens the live Karya site (https://karya.sagarchauhan7792.workers.dev) full screen. Recording, sync, Cloud AI,
reminders and the share sheet all come from the web app; the APK only adds a launcher icon, the share-sheet entry and
notification delegation. The site's `/.well-known/assetlinks.json` lists this app's signing key, so Chrome shows it
without a browser bar.

- Build: `.github/workflows/android.yml` (GitHub Actions, free). Every push that changes `apps/twa/` builds a signed APK
  and publishes it on the `android-latest` GitHub release. Run it by hand from the Actions tab too.
- Signing: repository secrets `ANDROID_KEYSTORE_B64` (PKCS#12, alias `karya`) and `ANDROID_KEYSTORE_PASSWORD`. Keep an
  offline copy of the keystore: a different key cannot update an installed app.
- Asset links: the worker serves `/.well-known/assetlinks.json` from `[vars] ANDROID_PACKAGE` and `ANDROID_CERT_SHA256`
  in `apps/web/wrangler.toml`. Update the fingerprint if the key ever changes.
- Needs Chrome (or another browser that supports Trusted Web Activities) on the phone. Sign in once inside the app.
