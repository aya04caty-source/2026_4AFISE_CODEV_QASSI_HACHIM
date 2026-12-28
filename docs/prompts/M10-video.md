# M10 — Vidéo de démonstration (issue #41)

> **Note (28 décembre 2026) — archive historique.** Les fichiers `rapport/video-demonstration-m10.mp4`,
> `rapport/sous-titres-video-m10.srt` et `rapport/video-m10-description.md` ont été retirés du dépôt.
> La vidéo finale (1 min 57, voix des deux membres, sans sous-titres) est en ligne :
> <https://drive.google.com/file/d/1PDqJctI8ucLRJiPhS6o8NB-sq7f7RCXe/view?usp=sharing>. Les références
> ci-dessous décrivent l'état de la tâche à sa date.

## Objectif

Produire une vidéo MP4 de 90 à 120 secondes, en français, montrant l'application réelle
« Clinique sous pression » de bout en bout : briefing, journée avec événements, actions du joueur,
bilan et IPC, campagne J1→J5, écran d'échec explicatif avec rejeu, persistance après rechargement
et lancement Docker en une commande.

## Contexte

- Application Next.js 15 (App Router), TypeScript strict, Canvas 2D, Zustand, 100 % client.
- Milestones M0–M9 fusionnés ; build de production servi localement (`next start`, port 3100)
  pour les captures, puis vérifié dans le conteneur Docker (port 3000).
- Parcours et `data-testid` issus de `e2e/mvp.spec.ts`, `e2e/campaign.spec.ts` et
  `src/ui/hud/SidePanel.tsx`.
- Graine de campagne principale : `20261201` (J1→J5, échec non atteint).
  Graine d'échec : `20261209` (stratégie passive ; 3 contrôles surprise non conformes →
  `retrait_agrement`).
- Événements visibles : médecin en retard (J1), vague de grippe (J2), panne de l'ECG et contrôle
  surprise (J3).

## Contraintes

- **Application réelle uniquement** : captures Playwright dans Edge headless, 1280×720 ; pas de
  maquette simulant l'interface.
- **Durée 90–120 s**, format MP4 H.264/AAC lisible sans lecteur spécifique, 720p.
- **Français** : voix off + sous-titres incrustés + fichier SRT détachable.
- **Rappel explicite** « aucun diagnostic médical » au briefing et en clôture.
- Aucun propos médical (diagnostic, prescription, posologie) ; uniquement des parcours
  organisationnels.
- Ne pas modifier le domaine, les contrats, ni les tests pour obtenir les images ; ne pas laisser
  de fichier temporaire dans le dépôt pendant un build Next/Docker (piège déjà rencontré : un
  fichier `scripts/_check-seed.ts` avait fait échouer un build Docker).
- La vidéo et sa description sont versionnées dans `rapport/`.

## Format attendu

- `rapport/video-demonstration-m10.mp4` — 1280×720, 30 i/s, H.264 High / yuv420p, AAC 48 kHz
  stéréo, `+faststart`.
- `rapport/sous-titres-video-m10.srt` — sous-titres français (UTF-8).
- `rapport/video-m10-description.md` — description, chapitres, limites, vérifications.
- `docs/prompts/M10-video.md` — ce document (storyboard, script, vérification consignée).

## Critères d'acceptation

- [x] durée comprise entre 90 et 120 s ;
- [x] montre le briefing, une journée avec événements (vague de grippe, panne ECG, contrôle
      surprise), les actions du joueur et le bilan avec IPC ;
- [x] montre la campagne J1→J5 et le bilan de campagne ;
- [x] montre un écran d'échec explicatif et le rejeu ;
- [x] montre la persistance après rechargement de la page ;
- [x] montre le lancement Docker (sorties réelles) ;
- [x] commentaire / sous-titres en français et mention « aucun diagnostic médical » ;
- [x] vidéo versionnée dans `rapport/` avec description et vérifications consignées.

## Storyboard

| Scène | Durée | Source réelle | Habillage / commentaire |
|---|---|---|---|
| 1 — Briefing & titre | 10,4 s | `clip-1.webm` complet + gel 1,2 s | Titre « Clinique sous pression », sous-titre, bandeau M10 |
| 2 — J1 médecin en retard | 13,43 s | `clip-2.webm` 0–13,43 s | Pause, sélection, affectation, bilan |
| 3 — Transmission & rechargement | 12,17 s | `clip-3.webm` 0–4,7 s ralenti ×0,5 + gel 2,8 s | Bandeau « Rechargement… » puis « Campagne 2/5 · trésorerie 10 025 € · réputation 50 — état conservé » |
| 4 — J2 vague de grippe | 13,1 s | `clip-3.webm` 17,2–30,3 s | Vague de grippe, priorisation, bilan |
| 5 — J3 panne ECG | 8,7 s | `clip-4.webm` 7,9–16,6 s | Bandeau « Réparer l'ECG a un coût · 30 min — aucun levier n'est gratuit » |
| 6 — J3 contrôle surprise | 10,0 s | `clip-4.webm` 60–70 s (+ gel 0,08 s) | Bandeau « Contrôle surprise : conformité 0/100 → réputation 47 » |
| 7 — J4–J5 bilan de campagne | 9,7 s | `clip-5.webm` 0–9,44 s + gel 0,26 s | Bandeau « Bilan : IPC moyen 37,3 · note finale 37,3 » |
| 8 — Échec & rejeu | 11,7 s | `clip-6c.webm` 193,56–199,20 s et 199,48–203,70 s (+ gel 1,83 s) | Bandeaux « Échec · Retrait d'agrément — graine 20261209 » et « Rejeu de la journée 5 — même graine, checkpoint J4 conservé » |
| 9 — Docker Compose | 7,8 s | Carte `terminal.png` (sorties réelles) | `up --build -d --wait`, HTTP 200, UID 1001, `ps` |
| 10 — Clôture | 12,4 s | Carte `closing.png` | 5 piliers, mention « Le jeu ne pose aucun diagnostic médical », dépôt |

Total : **109,4 s** (20 sous-titres).

## Script de la voix off

Synthèse `System.Speech` (Windows), voix `Microsoft Hortense Desktop` (fr-FR), `Rate = 1`,
10 pistes WAV (durée totale 94,87 s), décalage de 0,35 s par scène, silence complémentaire pour
atteindre la durée exacte de chaque scène.

| Scène | Texte prononcé |
|---|---|
| 1 | Clinique sous pression : un jeu sérieux de gestion d'une maison de santé. Ici, aucun diagnostic médical : seulement des parcours à organiser. |
| 2 | Jour 1. Un médecin est en retard. On met en pause, on sélectionne un patient dans la file et on l'affecte à un professionnel disponible. En fin de journée, l'IPC est calculé. |
| 3 | La journée suivante, la trésorerie, la réputation, la fatigue et le matériel sont transmis. Après rechargement de la page, la campagne reprend exactement au même point. |
| 4 | Jour 2 : une vague de grippe augmente l'afflux de patients. On priorise, on affecte, et le bilan montre l'impact des choix sur l'IPC. |
| 5 | Jour 3 : l'ECG tombe en panne. Le réparer coûte de l'argent et prend du temps : aucun levier n'est gratuit. |
| 6 | Plus tard, un contrôle surprise évalue l'attente, la saturation et les abandons. Le bilan de la journée en tient compte. |
| 7 | Les journées 4 et 5 s'enchaînent. À la fin de la campagne, le jeu affiche l'IPC moyen, les titres obtenus et la note finale. |
| 8 | Une campagne peut échouer : faillite, effondrement de l'équipe, scandale ou retrait d'agrément. L'écran explique la cause, et le rejeu relance la journée avec la même graine. |
| 9 | Le jeu se lance avec Docker Compose, sans backend : la simulation tourne entièrement dans le navigateur. |
| 10 | Clinique sous pression ne pose aucun diagnostic médical. Il fait éprouver les tensions permanentes entre accès, qualité, satisfaction, viabilité et bien-être du personnel. |

## Vérification consignée (22 décembre 2026)

Environnement : Windows, Node 22, Microsoft Edge headless (Playwright, `recordVideo` 1280×720),
ffmpeg 4.1.0 (libx264, libass), `System.Speech` fr-FR.

1. **Captures réelles** : 5 clips pour la campagne 20261201 + 1 clip pour l'échec/rejeu 20261209
   (sélection de graine via `new-seed`, J1–J2, puis J3–J5 en ×4 jusqu'au tick ≥ 246, `end-day`,
   détection de `campaign-failure`, clic `replay-day`, notice `campaign-replay-notice`).
   Les frames clés ont été extraites et inspectées (briefing, affectation, rechargement, grippe,
   panne, contrôle, bilan de campagne, échec, rejeu).
2. **Docker** : `docker compose up --build -d --wait` → image `clinique-sous-pression:latest`
   construite, conteneur `Healthy` ; `curl.exe -s -o NUL -w "HTTP %{http_code} - %{size_download} octets"`
   → `HTTP 200 - 11343 octets` ; `docker compose exec -T web id -u` → `1001` ;
   `docker compose ps` → `Up ... (healthy) 0.0.0.0:3000->3000/tcp` ; `docker compose down` → stack
   arrêtée et supprimée.
3. **Montage** : 10 scènes encodées en H.264 1280×720 à 30 i/s, piste audio concaténée, sous-titres
   ASS incrustés (police sans-serif, bandeau de scène en haut au centre, légendes en bas), rendu final
   avec `-movflags +faststart`.
4. **Contrôle du fichier livré** :
   - `ffmpeg -i rapport/video-demonstration-m10.mp4` : durée `00:01:49.42`, vidéo H.264 High
     `1280x720 [SAR 1:1 DAR 16:9]`, 30 i/s, audio AAC LC 48 kHz stéréo ;
   - `volumedetect` : moyenne −24,0 dB, pic −4,4 dB (voix présente sur toutes les scènes) ;
   - taille : 4 435 396 octets ; SHA-256 :
     `D59B614318F3819FA02C2CD8194746FF07EF25377AEC20C2412A7E41D600E32D` ;
   - relecture visuelle de 15+ images extraites : titre centré, bandeaux lisibles et non
     chevauchants, données conformes à l'écran (10 025 €, 30 min, conformité 0/100 →
     réputation 47, IPC moyen 37,3, retrait d'agrément, rejeu), mention « aucun diagnostic
     médical » visible au briefing et en clôture.

### Rafraîchissement #48 (24 décembre 2026)

Captures rejouées sur `develop` post-fusion de #44 (`d65b1d7`) avec le build de production
(`npm run build`, `next start -p 3100`), mêmes graines et mêmes scénarios :

1. Campagne `20261201` (scènes 1–7) : bilan J1 IPC 53 (Chef d'orchestre), J2 IPC 35 (Journée noire),
   J3 IPC 17 (Journée noire), J4 IPC 41, J5 IPC 41, bilan de campagne IPC moyen 37,3 / note finale
   37,3 ; trésorerie 10 025 €, réputation 50 → 47, contrôle surprise conformité 0/100.
2. Échec/rejeu `20261209` (scène 8) : retrait d'agrément au tick 240 de J5, rejeu J5 avec checkpoint
   J4 conservé.
3. Montage reconstruit (H.264 30 i/s + `mix.wav` inchangé + ASS incrusté) : durée `00:01:49.42`,
   volume moyen −24,0 dB, pic −4,4 dB, taille **3 683 790 octets**, SHA-256
   `E0A53F243A01FBF1A9E6D7BB1B2A43277ED857FD1911FCF94B6731BC4A948FF1`.
   SRT identique (20 sous-titres), images clés réinspectées (bandeaux et chiffres à l'écran conformes).

Commande de contrôle rapide :

```bash
ffmpeg -i rapport/video-demonstration-m10.mp4
ffmpeg -i rapport/video-demonstration-m10.mp4 -af volumedetect -f null -
ffmpeg -ss 82 -i rapport/video-demonstration-m10.mp4 -frames:v 1 controle.png
```

