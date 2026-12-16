#!/usr/bin/env bash
# Makes the ONE signing key of the Android app (once, ever) and prints the four values to paste as secrets of the GitHub environment `android-release`.
# Run it on your own computer, in a folder OUTSIDE this repository. The key file stays there: keep a copy somewhere safe (losing it = no update over the installed app, ever).
# Nothing is sent anywhere. Needs Java's `keytool` (JDK 17) and `base64`.
set -euo pipefail
umask 077 # the key file is born readable by you only

if ! command -v keytool >/dev/null 2>&1; then echo "ما لقيت keytool: ثبّت Java (JDK 17) وجرّب مرة تانية." >&2; exit 1; fi

out="${1:-zaki-mediabuyer.jks}"
if [ -e "$out" ]; then echo "الملف $out موجود: ما بكتب فوقو (المفتاح بيتعمل مرة وحدة)." >&2; exit 1; fi
out_abs="$(cd "$(dirname "$out")" 2>/dev/null && pwd)/$(basename "$out")"
if top="$(cd "$(dirname "$out_abs")" && git rev-parse --show-toplevel 2>/dev/null)" && [ -f "$top/android/update.json" ]; then
  echo "أنت جوّا مجلد المشروع: اطلع لمجلد برّاه (المفتاح ما بينحط بالمستودع أبداً)." >&2
  exit 1
fi

rand() { head -c 96 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }
pass="$(rand)"
alias_name="zaki"

# a PKCS12 keystore uses ONE password for the store and the key
# the password goes to keytool through the environment (never on the command line, where `ps` would show it)
export KS_PASS="$pass"
if ! keytool -genkeypair -keystore "$out" -storetype PKCS12 -alias "$alias_name" -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass:env KS_PASS -keypass:env KS_PASS -dname "CN=Zaki Media Buyer" >/dev/null 2>"$out.err"; then
  echo "keytool فشل:" >&2
  grep -v "^Picked up" "$out.err" >&2 || true
  rm -f "$out" "$out.err"
  exit 1
fi
rm -f "$out.err"
chmod 600 "$out"

echo
echo "تمام. انعمل الملف: $(pwd)/$out  (احفظ منو نسخة بمكان آمن)"
echo
echo "حطّ هالأربع قيم أسرار بـ GitHub: Settings ← Environments ← android-release ← Add secret"
echo "(والبيئة مقيّدة بفرع main بس):"
echo
echo "ANDROID_KEYSTORE_PASSWORD = $pass"
echo "ANDROID_KEY_PASSWORD      = $pass"
echo "ANDROID_KEY_ALIAS         = $alias_name"
echo "ANDROID_KEYSTORE_B64      = (السطر الجاي كامل)"
base64 < "$out" | tr -d '\n'
echo
echo
echo "بعد ما تحطّهم، امسح هالشاشة (ما تلصقهم بأي محادثة)."
