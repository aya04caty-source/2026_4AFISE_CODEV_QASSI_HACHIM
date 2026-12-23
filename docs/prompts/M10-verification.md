# M10 — Vérification finale et clôture (issue #42)

## Objectif

Vérifier la version finale de « Clinique sous pression » contre le PRD (§11.2–11.3), exécuter et
consigner toutes les vérifications automatisées et manuelles de M10, mettre à jour le README et les
ADR (statuts acceptés), relever les écarts et ouvrir les correctifs nécessaires.

## Contexte

- Lots M10 : #38 équilibrage (PR #44, `feat/balance-m10`), #39 Docker/CI (PR #43, fusionnée
  `c96d262`), #40 rapport (PR #45, `docs/m10-rapport`), #41 vidéo (PR #46, `docs/m10-video`).
- `docs/prd.md` §8.2 (titres), §11.2 (critères de version finale), §11.3 (critère de qualité du score).
- `docs/balance/synthese-m10.md`, `docs/balance/resultats-m10.csv`, ADR-0009 (branche #44).
- `docs/adr/0007-evenements-et-reparations.md`, `0008-campagne-echecs-rejeu.md`.
- `README.md` (état `develop` post-#43).
- CI : `.github/workflows/ci.yml` (jobs `quality`, `e2e`, `docker`).

## Contraintes

- Ne pas modifier `src/domain/` ni le contrat gelé dans cette PR de vérification.
- Ne pas auto-fusionner : laisser la revue croisée à `@Meryem2720`.
- Ne pas inventer de résultats : chaque chiffre consigné provient d'une exécution réelle ou d'un
  fichier versionné.
- Conserver l'ordre de fusion : #44 → #45 → #46 → #42 (dépendances documentaires).
- Aucun contenu médical ; rappeler la limite « aucun diagnostic médical ».

## Format attendu

- `docs/verification-m10.md` : état des lots, commandes/résultats, PRD §11.2 critère par critère,
  verdict PRD §11.3, écarts et correctifs, conclusion sur la porte M10.
- `docs/prompts/M10-verification.md` : ce prompt structuré et la vérification consignée.
- `README.md` : `npm run balance`, section Équilibrage, livrables M10, structure et documentation.
- ADR-0007 et ADR-0008 : statut **accepté**. ADR-0009 : statut **accepté** (mis à jour dans #44).
- Issues #47 (titres/badges, PRD §8.2) et #48 (cohérence vidéo après #44) ouvertes.

## Critères d'acceptation

- [x] prompt M10 archivé (`M10-equilibrage-livraison.md` dans #44, complété par ce document) ;
- [x] `npm run lint`, `typecheck`, `test`, `build`, `test:e2e`, `balance` et Docker lancés et consignés ;
- [x] PRD §11.2 vérifié critère par critère (écart titres §8.2 tracé, #47) ;
- [x] PRD §11.3 vérifié : aucune stratégie en tête sur toutes les journées, passive clairement perdante ;
- [x] README et ADR-0007/0008/0009 en statut accepté ;
- [x] écarts et correctifs consignés, issues #47 et #48 ouvertes ;
- [x] revue croisée effectuée le 23 décembre 2026 (approbations #44/#45/#46, relecture #49).

## Vérification consignée (22 décembre 2026, complétée le 23 décembre 2026)

Environnement : Windows, Node.js v22.16.0 en vérification finale, npm 11, Docker 29.10.1,
Compose 5.8.1, Playwright 1.66.1 (Edge/Chromium headless).

- `develop` après fusions #43 (`c96d262`), #44 (`d65b1d7`), #45 (`abc77d8`), #46 (`c17ff9c`) :
  `lint` OK, `typecheck` OK, `test` **260/260** (21 fichiers), `build` OK (route `/` 24,6 kB,
  First Load JS 127 kB), `test:e2e` **4/4**, `npm run balance` OK (CSV 301 lignes ; SHA-256
  CSV `7BCCFA85…`, synthèse `B529BF10…`, identiques aux empreintes de #38), aucun diff après
  exécution. Docker `Healthy`, `HTTP 200 - 11343 octets`, UID `1001` (`nextjs`), CI à 3 jobs verte.
- Revues croisées effectuées le 23 décembre 2026 : #44 approuvée (lint, typecheck, 260 tests,
  build, balance déterministe, contrat inchangé) ; #45 approuvée après correction du décompte
  d'ADR (9 ADR, PDF régénéré 2 pages, 105 730 octets) ; #46 approuvée (MP4 109,42 s, 720p,
  SHA-256 et SRT vérifiés) ; #49 relue avant fusion.
- PRD §11.3 : J1 Active/Prudente (90,5 à égalité), J2 Active (82,8 vs 81,7), J3–J5 Prudente
  (83,3 / 84,6 / 78,7) → aucune stratégie seule en tête sur toutes les journées. Passive : 16,6
  d'IPC moyen, 0 patient vu, 35,3 abandons/jour, 5 échecs/20 → clairement perdante.
- Écarts : #47 (titres et badges manquants, PRD §8.2) ; #48 (recapture éventuelle de la vidéo après
  fusion de #44) ; e2e échec/rejeu absent (couvert domaine + vidéo). Ce sont des dettes documentées
  hors milestone M10, non bloquantes pour la livraison.
- Détail complet : `docs/verification-m10.md`.
