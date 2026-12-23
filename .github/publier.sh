#!/bin/bash
# Met en ligne la version décrite par pc/package.json et android/android.json, une seule fois.
# Usage : publier.sh <dossier de l'installateur Windows>
set -euo pipefail
version=$(jq -r .version pc/package.json)
name=$(jq -r .versionName android/android.json)
apk=$(jq -r .file android/android.json)
# Le PC peut avancer seul ; Android garde alors sa version, jamais plus récente que celle du PC.
[ "$(printf '%s\n' "$name.0" "$version" | sort -V | tail -1)" = "$version" ] || { echo "::error::Android en $name, plus récent que le PC en $version"; exit 1; }
echo "$(jq -r .sha256 android/android.json)  android/$apk" | sha256sum -c -
[ "$(stat -c%s "android/$apk")" = "$(jq -r .size android/android.json)" ]
setup="$1/Iptv-Zko-Setup-$version.exe"
grep -qx "version: $version" "$1/latest.yml"
[ -s "$setup" ]
if gh api "repos/$GITHUB_REPOSITORY/releases/tags/v$version" >/dev/null 2>&1; then
  echo "::notice::La version $version est déjà en ligne : rien à faire."
  exit 0
fi
# Créée en brouillon, puis visible quand tous les fichiers y sont.
gh release create "v$version" --repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "Iptv-Zko ${version%.0}" --notes-file nouveautes.md \
  "$setup" "$1/latest.yml" "android/$apk" android/android.json
