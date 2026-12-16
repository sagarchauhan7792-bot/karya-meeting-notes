#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
node ../../tools/restore-android-assets.mjs
B="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/35.0.0"
A="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p classes dex
java -jar "${ECJ_JAR:?Set ECJ_JAR to Eclipse ECJ jar}" -nowarn -proc:none -1.8 -classpath sherpa-classes.jar:kotlin.jar -bootclasspath "$A:$B/core-lambda-stubs.jar" -d classes *.java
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
