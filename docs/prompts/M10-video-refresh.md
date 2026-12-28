# M10 — Rafraîchissement de la vidéo après équilibrage (issue #48)

> **Note (28 décembre 2026) — archive historique.** Les fichiers `rapport/video-demonstration-m10.mp4`,
> `rapport/sous-titres-video-m10.srt` et `rapport/video-m10-description.md` ont été retirés du dépôt.
> La vidéo finale (1 min 57, voix des deux membres, sans sous-titres) est en ligne :
> <https://drive.google.com/file/d/1PDqJctI8ucLRJiPhS6o8NB-sq7f7RCXe/view?usp=sharing>. Les références
> ci-dessous décrivent l'état de la tâche à sa date.

## Objectif

Rejouer les captures de référence de la vidéo M10 sur le build final `develop` (post-#44) et mettre à
jour les livrables concernés si les valeurs affichées ont changé.

## Contexte

- Vidéo M10 initiale capturée sur `c96d262` avant fusion de #44 (`d65b1d7`, équilibrage).
- Graines rejouées : `20261201` (campagne J1→J5) et `20261209` (échec/rejeu passive).
- Sources : `rapport/video-m10-description.md`, `docs/prompts/M10-video.md`,
  `rapport/sous-titres-video-m10.srt`, `docs/verification-m10.md` (écart É2).

## Contraintes

- Application réelle uniquement (Next.js build de production, Edge headless Playwright, 1280×720).
- Durée 90–120 s, H.264 High / AAC 48 kHz, sous-titres incrustés et SRT, mention « aucun diagnostic
  médical ».
- Ne pas modifier le domaine, les contrats, ni les tests.
- Chiffres de la vidéo cohérents avec le rapport et les résultats M10 finaux ; aucun fichier
  temporaire dans le dépôt.

## Format attendu

- `rapport/video-demonstration-m10.mp4`, `rapport/sous-titres-video-m10.srt` mis à jour.
- `rapport/video-m10-description.md`, `docs/prompts/M10-video.md` complétés (valeurs, durée, hash).
- `docs/verification-m10.md` mis à jour sur l'écart É2.

## Critères d'acceptation

- [x] mêmes graines et mêmes scénarios rejoués sur le build post-#44 ;
- [x] valeurs affichées inspectées sur images extraites et cohérentes avec le rapport ;
- [x] durée 90–120 s, format H.264/AAC, voix et sous-titres intacts ;
- [x] hash, taille et vérifications consignés ;
- [ ] revue croisée de `@Meryem2720` avant fusion.

## Vérification consignée (24 décembre 2026)

- Build production `npm run build` OK, serveur `next start -p 3100` HTTP 200.
- 6 clips recapturés (`clip-1` à `clip-5`, `clip-6c`) ; scène 6c corrigée (échec au tick 240 de J5,
  rejeu J5 avec checkpoint J4).
- Valeurs post-#44 relevées : J1 IPC 53, J2 35, J3 17, J4 41, J5 41 ; IPC moyen 37,3 ; note finale
  37,3 ; trésorerie 10 025 € ; réputation 50 puis 47 ; conformité 0/100 ; retrait d'agrément 20261209.
- Montage ffmpeg 4.1.0 : 10 scènes, 109,42 s, 1280×720 30 i/s, H.264 High / AAC 48 kHz stéréo,
  `+faststart`, volume moyen −24,0 dB, pic −4,4 dB.
- Fichier livré : 3 683 790 octets ; SHA-256
  `E0A53F243A01FBF1A9E6D7BB1B2A43277ED857FD1911FCF94B6731BC4A948FF1`.
- SRT régénéré identique (20 sous-titres) ; images clés contrôlées (26,5 s ; 31,5 s ; 54,5 s ;
  63,5 s ; 72,5 s ; 82 s ; 86 s) : bandeaux lisibles, chiffres conformes, aucune chevauchée.
