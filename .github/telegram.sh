#!/bin/bash
# Annonce sur le canal Telegram la version décrite par pc/src/nouveautes.json.
# TELEGRAM_JETON (jeton du robot) et TELEGRAM_CANAL (@nom ou identifiant) viennent des secrets du dépôt ; sans eux, rien n'est envoyé.
set -euo pipefail
if [ -z "${TELEGRAM_JETON:-}" ] || [ -z "${TELEGRAM_CANAL:-}" ]; then
  echo "::notice::Canal Telegram non réglé (secrets TELEGRAM_JETON et TELEGRAM_CANAL) : pas d'annonce."
  [ "${GITHUB_EVENT_NAME:-}" != workflow_dispatch ] # lancé à la main, le manque doit se voir
  exit
fi
version=$(jq -r .version pc/package.json)
name=$(jq -r .versionName android/android.json)
apk=$(jq -r .file android/android.json)
tag=$(printf '%s\n' "$name.0" "$version" | sort -V | tail -1)
files="https://github.com/$GITHUB_REPOSITORY/releases/download/v$tag"
message=$(jq --arg canal "$TELEGRAM_CANAL" --arg titre "Iptv-Zko ${tag%.0}" \
  --arg pc "$files/Iptv-Zko-Setup-$version.exe" --arg android "$files/$apk" '
  def net: gsub("&"; "&amp;") | gsub("<"; "&lt;") | gsub(">"; "&gt;");
  def ligne: if type == "string" then "• " + net
    else to_entries[] | "• <b>" + {pc: "PC", android: "Télé et Android"}[.key] + " :</b> " + (.value | net) end;
  # Telegram refuse plus de 4096 caractères : on retire des lignes entières, jamais un bout de balise.
  def tient: if (join("\n\n") | length) > 3500 then .[:-1] | tient else . end;
  {
    chat_id: $canal,
    parse_mode: "HTML",
    link_preview_options: {is_disabled: true},
    text: ("🎬 <b>" + $titre + " est disponible</b>\n\n" + ([.[0].changes[] | ligne] | tient | join("\n\n"))
      + "\n\nDéjà installée ? L’application vous propose la mise à jour toute seule."),
    reply_markup: {inline_keyboard: [[{text: "Télé et Android", url: $android}, {text: "PC Windows", url: $pc}]]}
  }' pc/src/nouveautes.json)
# Le jeton passe par l'entrée de curl : il n'apparaît ni dans les commandes ni dans le journal.
answer=$(printf 'url = "%s/bot%s/sendMessage"\n' "${TELEGRAM_API:-https://api.telegram.org}" "$TELEGRAM_JETON" |
  curl -sS --max-time 30 --retry 3 -K - -H 'Content-Type: application/json' --data-binary @<(printf '%s' "$message")) || answer='{}'
if [ "$(jq -r '.ok // false' <<<"$answer" 2>/dev/null)" = true ]; then
  echo "Annonce envoyée sur Telegram."
else
  echo "::warning::Annonce Telegram refusée : $(jq -r '.description // "pas de réponse"' <<<"$answer" 2>/dev/null || echo "réponse illisible")"
  exit 1 # la mise en ligne, elle, continue : voir continue-on-error dans windows.yml
fi
