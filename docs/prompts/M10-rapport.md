# M10 — Rapport de projet PDF

## Objectif

Produire le rapport de projet final M10 (2–3 pages, PRD §11.2) : sujet, périmètre et limite
« aucun diagnostic », concept et score, architecture et co-développement humain–IA, vérifications,
résultats d’équilibrage, difficultés et corrections, références.

## Contexte

- `docs/prd.md` §1–§11 — concept, piliers, événements, titres, échecs, critères §11.2–11.3
- `docs/domain-model.md` — domaine simulé, déterminisme, leviers
- `docs/adr/0001` à `0009`, `docs/prompts/M1-…` à `M10-…`
- `docs/balance/synthese-m10.md`, `docs/balance/resultats-m10.csv` — résultats M10
- `AGENTS.md` — rôles QASSI/HACHIM, revues croisées, prompts archivés, ADR
- `README.md` — commandes, structure, livrables

## Contraintes

- Document lisible en 2–3 pages A4, source versionnée à côté du PDF.
- Aucun contenu médical ; la limite « le jeu ne pose aucun diagnostic » est explicite.
- Chiffres alignés sur les vérifications réelles (tests, e2e, build, Docker, balance 20 graines).
- Mentionner la correction de l’attribution des titres (issue #47, ADR-0009) sans présenter d’ancienne
  limite comme encore ouverte.
- Ne pas modifier `src/`, `tests/`, `contracts/` ; livrable documentaire uniquement.

## Format attendu

- `rapport/rapport-m10.html` — source mise en page (imprimable A4).
- `rapport/rapport-m10.pdf` — PDF 2–3 pages généré depuis la source.
- `docs/prompts/M10-rapport.md` — ce prompt et sa vérification consignée.

## Critères d’acceptation

- [x] PDF de 2–3 pages dans `rapport/`, source versionnée à côté.
- [x] Sujet, périmètre, limite « aucun diagnostic » et boucle de jeu présentés.
- [x] Cinq piliers, système de score, événements, titres et états d’échec expliqués.
- [x] Architecture (domaine pur déterministe, moteur, UI, contrat gelé, persistance) et démarche
      de co-développement (rôles, prompts, revues croisées, ADR) décrites.
- [x] Vérifications (271 tests/22 fichiers, 5 e2e, build, Docker healthy, CI) et résultats
      d’équilibrage M10 (passive 16,6 ; active 82,8 ; prudente 83,7 ; pas de domination piliers ni
      journées) consignés.
- [x] Difficultés et corrections documentées (KPI d’inaction, paliers/leviers, contagion de la
      vague de grippe, rejeu/première réussite, attribution des titres corrigée par l’issue 47).
- [x] Contrôles et mécanismes d’interaction, modélisation du domaine et retour critique sur la
      démarche ajoutés ; emplacement du lien vidéo (en-tête et livrables) présent.
- [x] Références PRD, modèle de domaine, ADR, prompts et livrables.

## Vérification consignée (2026-12-22)

- Rendue avec Microsoft Edge headless (Playwright `page.pdf`, A4, impression des fonds) :
  `rapport/rapport-m10.pdf`, **2 pages**, 105 730 octets (régénéré après la relecture croisée du 23/12/2026).
- Relecture croisée : correction du décompte d'ADR (9 ADR, `0001` à `0009`, et non 10) dans la source
  et le PDF.
- Relecture visuelle : tableau des résultats et encadré « à retenir » non coupés, accents et
  symboles français corrects.
- Aucun fichier de code modifié par ce lot.

## Mise à jour du 27 décembre 2026

- Corrections de fond : actions réellement disponibles dans l’interface (retrait de « ouvrir des
  salles » et « appeler un renfort », ajout du report de patient), objectif de PR et règle de revue
  croisée, chiffres de vérification post-PR #52 (271 tests / 22 fichiers, 5 e2e, route `/` 25,9 kB,
  First Load JS 129 kB), titre corrigé par l’issue #47.
- Ajouts : lien vidéo (en-tête et section livrables, placeholder à remplacer par le lien de mise en
  ligne), contrôles et mécanismes d’interaction, modélisation du domaine, retour critique sur la
  démarche (9 PR sur les 21 premières fusionnées sans revue formelle sur GitHub).
- PDF régénéré avec Microsoft Edge headless (Playwright `page.pdf`, A4, impression des fonds) :
  `rapport/rapport-m10.pdf`, **3 pages**, 117 621 octets. Aperçu HTML contrôlé (2447 px de haut à
  794 px de large) : aucun tableau coupé, accents corrects.
- Point de relecture pour Meryem : valider le retour critique sur la démarche, qui parle en leur nom,
  et remplacer les deux occurrences `[COLLER LE LIEN ICI]` par le lien vidéo publié.
- Aucun fichier de code modifié par ce lot.
