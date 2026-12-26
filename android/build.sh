#!/usr/bin/env bash
# Build the Rasin Sazeh APK without Gradle: aapt2 + javac + d8 + zipalign
# + apksigner. Requires JDK 17 and an Android SDK with platform android-34
# and build-tools 34.0.0.
#
#   JAVA_HOME=/path/to/jdk ANDROID_HOME=/path/to/sdk ./build.sh
#
# Signing: uses $KEYSTORE/$KEY_ALIAS/$KEYSTORE_PASS/$KEY_PASS when set,
# otherwise generates a local debug keystore (debug.keystore, not committed).
# A debug-signed APK may not install over a differently signed release;
# uninstall the old app first if Android refuses the update. App data lives
# on the server, so uninstalling the APK does not delete workshop data.
set -euo pipefail
cd "$(dirname "$0")"

: "${JAVA_HOME:?Set JAVA_HOME to a JDK 17}"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}"
export PATH="$JAVA_HOME/bin:$PATH"

BT="$ANDROID_HOME/build-tools/34.0.0"
PLATFORM="$ANDROID_HOME/platforms/android-34/android.jar"
SRC="app/src/main"
OUT="build"
rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex"

echo "== compile resources =="
"$BT/aapt2" compile --dir "$SRC/res" -o "$OUT/res.zip"
"$BT/aapt2" link \
  -o "$OUT/unsigned.apk" \
  -I "$PLATFORM" \
  --manifest "$SRC/AndroidManifest.xml" \
  --java "$OUT/gen" \
  "$OUT/res.zip"

echo "== compile java =="
find "$SRC/java" "$OUT/gen" -name '*.java' > "$OUT/sources.txt"
javac -source 17 -target 17 -encoding UTF-8 \
  -classpath "$PLATFORM" \
  -d "$OUT/classes" \
  @"$OUT/sources.txt"

echo "== dex =="
"$BT/d8" --lib "$PLATFORM" --min-api 24 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')

echo "== package =="
cp "$OUT/unsigned.apk" "$OUT/with-dex.apk"
(cd "$OUT/dex" && zip -q "../with-dex.apk" classes.dex)
"$BT/zipalign" -f 4 "$OUT/with-dex.apk" "$OUT/aligned.apk"

KEYSTORE="${KEYSTORE:-debug.keystore}"
KEY_ALIAS="${KEY_ALIAS:-androiddebugkey}"
KEYSTORE_PASS="${KEYSTORE_PASS:-android}"
KEY_PASS="${KEY_PASS:-android}"
if [ ! -f "$KEYSTORE" ]; then
  echo "== generate debug keystore =="
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" -alias "$KEY_ALIAS" \
    -storepass "$KEYSTORE_PASS" -keypass "$KEY_PASS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Rasin Sazeh Debug,O=Rasin Sazeh,C=IR"
fi

echo "== sign =="
"$BT/apksigner" sign \
  --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEYSTORE_PASS" --key-pass "pass:$KEY_PASS" \
  --out "$OUT/rasin-saze.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT/rasin-saze.apk"
"$BT/aapt2" dump badging "$OUT/rasin-saze.apk" > "$OUT/badging.txt"
grep -E "^(package|sdkVersion|targetSdkVersion|uses-permission|application-label):" "$OUT/badging.txt" || true
ls -lh "$OUT/rasin-saze.apk"
echo "APK ready: $OUT/rasin-saze.apk"
