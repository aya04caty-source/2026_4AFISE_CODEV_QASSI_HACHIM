# M10 — Vidéo avec voix réelles (piste de remplacement, 27 décembre 2026)

> **Note (28 décembre 2026) — archive historique.** Les fichiers `rapport/video-demonstration-m10.mp4`,
> `rapport/sous-titres-video-m10.srt` et `rapport/video-m10-description.md` ont été retirés du dépôt.
> La vidéo finale (1 min 57, voix des deux membres, sans sous-titres) est en ligne :
> <https://drive.google.com/file/d/1PDqJctI8ucLRJiPhS6o8NB-sq7f7RCXe/view?usp=sharing>. Les références
> ci-dessous décrivent l'état de la tâche à sa date.

## Objectif

Remplacer, si le temps le permet avant le rendu du 28 décembre 2026, la voix synthétique et le montage
actuel de la vidéo M10 par une démonstration commentée par les deux membres de l’équipe (HACHIM et
QASSI/Meryem), d’une durée cible d’environ 1 min 45.

En cas de manque de temps, appliquer le repli : conserver la vidéo actuelle
(`rapport/video-demonstration-m10.mp4`, 109,42 s) et remplacer **uniquement** la piste de voix
synthétique par les voix réelles, en lisant exactement les sous-titres de
`rapport/sous-titres-video-m10.srt` (ils sont incrustés dans l’image).

## Contexte

- Vidéo actuelle : 10 scènes, 1280×720, 30 i/s, H.264/AAC, voix `System.Speech` fr-FR, sous-titres
  incrustés + SRT ; voir `docs/prompts/M10-video.md` et `M10-video-refresh.md`.
- Script de référence préparé le 27 décembre 2026, réparti entre les deux voix, avec indications de
  ce qu’il faut montrer à l’écran.
- La vidéo reste une captation de l’application réelle ; aucun diagnostic, aucune prescription.

## Contraintes

- Durée finale comprise entre **90 et 120 secondes** : chronométrer une lecture complète avant de
  filmer.
- Répartition des voix : HACHIM pour l’introduction, les événements et la transmission ; QASSI pour
  la prise en main, le bilan et la clôture (ajustable d’un commun accord).
- Filmer en plusieurs petits morceaux, puis assembler ; garder le format 1280×720, 30 i/s,
  H.264/AAC, `+faststart`.
- Mettre à jour la description, le prompt, le SRT et l’empreinte SHA-256 si le fichier livré change.
- Déposer la vidéo en ligne (YouTube « non répertorié », pas « privé ») puis tester le lien en
  navigation privée avant de le coller dans le rapport.

## Script proposé (environ 1 min 45)

| Temps | Voix | À l’écran | Texte à dire |
|---|---|---|---|
| 0:00 – 0:12 | HACHIM | Briefing du jour 1 | « Bonjour, nous sommes Hachim et Qassi. Voici *Clinique sous pression*, un jeu sérieux où l’on gère une maison de santé pendant cinq jours. Le jeu ne pose aucun diagnostic : on organise des parcours. » |
| 0:12 – 0:24 | QASSI | Démarrer, puis montrer le plan et le panneau | « Je démarre la journée. À gauche, le plan vu de dessus : chaque rond est un patient, et sa couleur indique sa priorité. À droite, les indicateurs et la file d’attente. » |
| 0:24 – 0:42 | QASSI | Espace, clic sur un patient, P1, affectation, puis ×4 | « Avec la barre d’espace, je mets en pause. Je clique sur un patient, je change sa priorité, puis je l’affecte à un professionnel compatible et libre. Je peux aussi le reporter, mais cela coûte de la réputation. Ensuite, j’accélère le temps. » |
| 0:42 – 0:56 | HACHIM | Événement « Médecin en retard », puis jour 2 | « Des événements perturbent l’organisation. Le jour 1, un médecin a 90 minutes de retard. Le jour 2, une vague de grippe multiplie les arrivées par 2,5. » |
| 0:56 – 1:09 | HACHIM | Jour 3 : panne ECG, clic sur réparer | « Le jour 3, l’ECG tombe en panne et les examens sont bloqués. Je peux le réparer : cela coûte 200 euros et prend 30 minutes. Chaque choix a un prix. » |
| 1:09 – 1:25 | QASSI | Fermer la journée, bilan | « En fin de journée, le jeu calcule un score sur 100 à partir de cinq piliers : accès, qualité, satisfaction, viabilité et bien-être de l’équipe. Négliger un pilier entraîne une pénalité. » |
| 1:25 – 1:38 | HACHIM | Journée suivante, puis bilan de campagne | « La trésorerie, la fatigue, le matériel et la réputation passent au jour suivant. La campagne peut échouer, par exemple en cas de faillite. On peut alors rejouer la journée. » |
| 1:38 – 1:45 | QASSI | Badges et note finale | « À la fin, on obtient une note et des badges selon sa façon de gérer. Merci ! » |

## Repli si manque de temps

1. Conserver `rapport/video-demonstration-m10.mp4` et ses 10 scènes.
2. Enregistrer deux pistes voix (HACHIM et QASSI) en lisant exactement le texte de
   `rapport/sous-titres-video-m10.srt`, sans modifier les sous-titres incrustés.
3. Remplacer la piste audio d’origine par le mix des deux voix (niveau moyen proche de −24 dB,
   pas d’écrêtage), garder la durée 109,42 s et vérifier la synchronisation sur les 20 sous-titres.
4. Contrôler le nouveau fichier (`ffmpeg -i`, `volumedetect`, SHA-256) et mettre à jour
   `rapport/video-m10-description.md`, `docs/prompts/M10-video.md` et `docs/verification-m10.md`.

## Critères d’acceptation

- [x] Script réparti entre les deux voix et indications à l’écran prêts (ce document).
- [ ] Lecture chronométrée entre 90 et 120 s.
- [ ] Vidéo enregistrée avec les voix réelles (ou repli audio seul) et contrôlée.
- [ ] Mise en ligne « non répertorié », lien testé en navigation privée.
- [ ] Deux placeholders `[COLLER LE LIEN ICI]` du rapport remplacés par le lien.
- [ ] Description, prompt et empreinte mis à jour si le fichier change.
