#!/bin/bash
# Met en ligne les versions décrites par pc/package.json et android/android.json, une seule fois.
# Usage : publier.sh <dossier de l'installateur Windows>
set -euo pipefail
version=$(jq -r .version pc/package.json)
name=$(jq -r .versionName android/android.json)
apk=$(jq -r .file android/android.json)
# PC et Android avancent chacun à leur rythme ; la version en ligne prend le numéro du plus récent.
tag=$(printf '%s\n' "$name.0" "$version" | sort -V | tail -1)
echo "$(jq -r .sha256 android/android.json)  android/$apk" | sha256sum -c -
[ "$(stat -c%s "android/$apk")" = "$(jq -r .size android/android.json)" ]
# Les deux applications et la page de la version donnent le même résumé.
news=pc/src/nouveautes.json
[ "$(jq -r '.[0].version' $news)" = "${tag%.0}" ]
unzip -p "android/$apk" assets/nouveautes.json | cmp - $news
unzip -p "android/$apk" assets/trailer.html | cmp - pc/src/trailer.html
setup="$1/Iptv-Zko-Setup-$version.exe"
grep -qx "version: $version" "$1/latest.yml"
[ -s "$setup" ]
if gh api "repos/$GITHUB_REPOSITORY/releases/tags/v$tag" >/dev/null 2>&1; then
  echo "::notice::La version $tag est déjà en ligne : rien à faire."
  exit 0
fi
notes=$(mktemp)
{
  jq -r '.[0].changes[] | if type == "string" then "- " + . else to_entries[] | "- **" + {pc: "PC", android: "Télé et Android"}[.key] + " :** " + .value end' $news
  printf '\n**PC :** `%s` · **Android :** `%s`\n' "$(basename "$setup")" "$apk"
} > "$notes"
# Créée en brouillon, puis visible quand tous les fichiers y sont.
gh release create "v$tag" --repo "$GITHUB_REPOSITORY" --target "$GITHUB_SHA" --title "Iptv-Zko ${tag%.0}" --notes-file "$notes" \
  "$setup" "$1/latest.yml" "android/$apk" android/android.json
# Une version vient vraiment d'être mise en ligne : le canal Telegram peut l'annoncer.
echo "nouvelle=oui" >> "${GITHUB_OUTPUT:-/dev/null}"
