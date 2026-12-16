#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
# The Sites origin is substituted into a temporary copy of the Java sources; source keeps the placeholder.
if [[ -z "${KARYA_ORIGIN:-}" || "$KARYA_ORIGIN" == *.invalid* ]]; then
  if [[ "${KARYA_ALLOW_PLACEHOLDER:-}" != 1 ]]; then
    echo "Set KARYA_ORIGIN to the authorized Sites origin, e.g. KARYA_ORIGIN=https://<your-site>. Placeholder .invalid origins are rejected; set KARYA_ALLOW_PLACEHOLDER=1 only for test builds." >&2
    exit 1
  fi
  KARYA_ORIGIN="${KARYA_ORIGIN:-https://karya.example.invalid}"
  echo "Warning: building with placeholder origin $KARYA_ORIGIN. Sign-in, sync and cloud transcription will not work." >&2
fi
if [[ ! "$KARYA_ORIGIN" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
  echo "KARYA_ORIGIN must be https://host[:port] with no path or trailing slash." >&2
  exit 1
fi
node ../../tools/restore-android-assets.mjs
B="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/35.0.0"
A="$ANDROID_HOME/platforms/android-35/android.jar"
rm -rf classes dex
mkdir -p classes dex
SRC="$(mktemp -d)"
trap 'rm -rf "$SRC"' EXIT
for f in *.java; do sed "s#https://karya[.]example[.]invalid#$KARYA_ORIGIN#g" "$f" > "$SRC/$f"; done
grep -qF "SITE=\"$KARYA_ORIGIN\"" "$SRC/MainActivity.java" || { echo "Origin substitution failed in MainActivity.java" >&2; exit 1; }
java -jar "${ECJ_JAR:?Set ECJ_JAR to Eclipse ECJ jar}" -nowarn -proc:none -1.8 -classpath sherpa-classes.jar:kotlin.jar -bootclasspath "$A:$B/core-lambda-stubs.jar" -d classes "$SRC"/*.java
"$B/d8" --release --lib "$A" --min-api 29 --output dex sherpa-classes.jar kotlin.jar classes/in/karya/sagar/*.class
"$B/aapt" package -f -M AndroidManifest.xml -S res -A assets -I "$A" -F raw.apk
zip -j raw.apk dex/classes*.dex
zip -q raw.apk lib/arm64-v8a/libonnxruntime.so lib/arm64-v8a/libsherpa-onnx-jni.so lib/arm64-v8a/lib{ggml*,llama*,karya-cli}.so
"$B/zipalign" -f 4 raw.apk aligned.apk
if [[ -z "${KARYA_KEYSTORE:-}" ]]; then
  echo "Built unsigned aligned.apk. For a signed build set KARYA_KEYSTORE and KARYA_STORE_PASSWORD_FILE."
  exit 0
fi
"$B/apksigner" sign --ks "$KARYA_KEYSTORE" --ks-pass "file:${KARYA_STORE_PASSWORD_FILE:?Set password file}" --out Karya-Auto-1.8-beta.apk aligned.apk
"$B/apksigner" verify --verbose Karya-Auto-1.8-beta.apk
