# IPTV Player pour PC

Lecteur Windows pour comptes Xtream Codes. L'application ne fournit aucun contenu.

    npm install
    npm start        # lancer (mpv doit être installé ; IPTV_MPV=chemin pour en indiquer un autre)
    npm test         # tests unitaires
    npm run dist     # installateur Windows, dans dist/

Avant `npm run dist`, placer `mpv.exe` dans `build/` (archive x86_64 de
https://sourceforge.net/projects/mpv-player-windows/files/64bit/, voir `build/LICENCE-mpv.txt` pour la version utilisée).

- `src/xtream.js` : API et analyse des réponses
- `src/player.js`, `src/mpv.js` : lecture, zapping, reconnexion, pilotage de mpv
- `src/store.js` : comptes, favoris, positions (mots de passe chiffrés par Windows)
- `src/ui/` : interface
