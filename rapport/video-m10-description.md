# Démonstration vidéo — M10

**Fichier :** [`video-demonstration-m10.mp4`](video-demonstration-m10.mp4)
**Sous-titres :** [`sous-titres-video-m10.srt`](sous-titres-video-m10.srt)
**Durée :** 1 min 49 s (109,4 s)
**Format :** 1280×720 (16:9), 30 i/s, H.264 High / yuv420p, AAC 48 kHz stéréo, `+faststart`
**Langue :** français — voix off + sous-titres incrustés (et fichier SRT détachable)

## Ce que montre la vidéo

La vidéo est une captation de **l'application réelle** (Next.js, build de production) jouée dans
Microsoft Edge par Playwright. Aucune maquette ni simulation de rendu : les écrans, les compteurs,
les événements et les bilans sont ceux du jeu. Les seules cartes ajoutées au montage sont la carte
terminal Docker (construite à partir des sorties réelles de `docker compose`) et la carte de clôture.

| Temps | Scène | Contenu démontré |
|---|---|---|
| 0:00 – 0:10 | Briefing | Titre, principe du jeu, campagne 1/5, avertissement « aucun diagnostic médical » |
| 0:10 – 0:24 | Jour 1 | Événement « Médecin en retard », pause, sélection d'un patient, affectation, fin de journée et IPC |
| 0:24 – 0:36 | Transmission & persistance | Passage au jour 2 (trésorerie 10 025 €, réputation 50), rechargement de la page, campagne 2/5 conservée |
| 0:36 – 0:49 | Jour 2 | Vague de grippe, priorisation, affectation, bilan de la journée |
| 0:49 – 0:58 | Jour 3 — panne ECG | Panne de l'ECG, réparation payante (30 min de délai) : « aucun levier n'est gratuit » |
| 0:58 – 1:08 | Jour 3 — contrôle surprise | Contrôle surprise (conformité 0/100, réputation 47), bilan de la journée |
| 1:08 – 1:18 | Journées 4–5 | Enchaînement des journées, bilan de campagne : IPC moyen 37,3, note finale 37,3, titres obtenus |
| 1:18 – 1:29 | Échec & rejeu | Graine 20261209 : échec « Retrait d'agrément » expliqué, rejeu de la journée 5 (checkpoint J4 conservé) |
| 1:29 – 1:37 | Docker | `docker compose up --build -d --wait`, HTTP 200, UID 1001, conteneur healthy |
| 1:37 – 1:49 | Clôture | Les 5 piliers en tension, rappel « Le jeu ne pose aucun diagnostic médical », dépôt |

## Limite pédagogique

La vidéo et le produit le répètent dès le briefing et sur la carte de clôture : **le jeu ne pose aucun
diagnostic médical**. Il simule uniquement des parcours organisationnels (accueil, file, affectation,
équipement, budget, campagne).

## Vérifications associées

- Captures : `clip-1.webm` à `clip-5.webm` (campagne, graine 20261201) et `clip-6c.webm` (échec/rejeu,
  graine 20261209), enregistrées en 1280×720 dans Edge headless.
- Docker : sorties réelles du 22 décembre 2026 — `Healthy`, `HTTP 200 - 11343 octets`,
  `docker compose exec -T web id -u` = `1001`, `docker compose ps` = `Up (healthy)` sur
  `0.0.0.0:3000->3000/tcp`.
- Montage : ffmpeg 4.1.0 (libx264, libass), voix off `System.Speech` fr-FR (Microsoft Hortense Desktop).
- Contrôle du fichier livré : durée 00:01:49.42, 1280×720, 30 i/s, H.264 + AAC, volume moyen −24,0 dB,
  pic −4,4 dB, SHA-256 `D59B614318F3819FA02C2CD8194746FF07EF25377AEC20C2412A7E41D600E32D`.
- Rafraîchissement (#48, 24 décembre 2026) : captures rejouées sur `develop` après fusion de #44
  (`d65b1d7`). Les chiffres affichés changent sur les journées de la campagne 20261201
  (J1 : 53, J2 : 35, J3 : 17, J4 : 41, J5 : 41) ; l'IPC moyen, la note finale (37,3), la trésorerie
  (10 025 €), la réputation (50 puis 47) et la conformité (0/100) restent conformes au rapport.
  Contrôle du fichier livré : durée 00:01:49.42, 1280×720, 30 i/s, H.264 + AAC, volume moyen −24,0 dB,
  pic −4,4 dB, taille 3 683 790 octets, SHA-256
  `E0A53F243A01FBF1A9E6D7BB1B2A43277ED857FD1911FCF94B6731BC4A948FF1`.
- Détail du storyboard, du script et des commandes : `docs/prompts/M10-video.md`,
  rafraîchissement #48 : `docs/prompts/M10-video-refresh.md`.

