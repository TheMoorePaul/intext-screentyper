#!/usr/bin/env bash
# Starts a brand-new emulated Android 16 phone on a GitHub Linux runner, replacing the last one, and returns once it's up.
# For scripts/android-scan.mjs. The Play Store image matters: Play Protect isn't on the others.
set -euo pipefail
image='system-images;android-36;google_apis_playstore;x86_64'
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
adb="$ANDROID_HOME/platform-tools/adb"
log="$RUNNER_TEMP/emulator.log"
pidfile="$RUNNER_TEMP/emulator.pid"
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"

# Let this user use the runner's hardware virtualization; without it the phone is too slow to be any use
sudo chmod 666 /dev/kvm

if [ ! -d "$ANDROID_HOME/system-images/android-36/google_apis_playstore/x86_64" ] || [ ! -x "$ANDROID_HOME/emulator/emulator" ]; then
  # (yes ends with an error once sdkmanager stops reading, hence the || true)
  (yes || true) | "$tools/sdkmanager" --install platform-tools emulator "$image" > /dev/null
fi

# The last phone goes, with everything on it
if [ -f "$pidfile" ]; then
  old=$(cat "$pidfile")
  timeout 30 "$adb" emu kill || true
  for _ in $(seq 30); do kill -0 "$old" 2>/dev/null || break; sleep 1; done
  kill -9 "$old" 2>/dev/null || true
  rm -f "$pidfile"
fi
rm -rf "$ANDROID_AVD_HOME"
mkdir -p "$ANDROID_AVD_HOME" "$HOME/.android"

# A Play Store phone only trusts the adb key that existed when it started
[ -s "$HOME/.android/adbkey" ] || "$adb" keygen "$HOME/.android/adbkey"
"$adb" start-server

echo no | "$tools/avdmanager" create avd --name intext --package "$image" --device pixel_6 > /dev/null
{ echo 'hw.ramSize=6144'; echo 'hw.cpu.ncore=4'; echo 'disk.dataPartition.size=8G'; } >> "$ANDROID_AVD_HOME/intext.avd/config.ini"
nohup "$ANDROID_HOME/emulator/emulator" -avd intext -no-window -no-audio -no-boot-anim -no-snapshot -gpu swangle >> "$log" 2>&1 &
pid=$!
echo "$pid" > "$pidfile"

for _ in $(seq 180); do
  kill -0 "$pid" 2>/dev/null || { echo "The emulator stopped:"; tail -30 "$log"; exit 1; }
  if [ "$(timeout 10 "$adb" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; then echo "Phone started"; exit 0; fi
  sleep 3
done
echo "The phone didn't start in time:"; tail -30 "$log"; exit 1
