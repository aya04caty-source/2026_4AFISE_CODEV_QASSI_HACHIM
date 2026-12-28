# M10 - Docker, démarrage en une commande et CI

## Objectif

Vérifier et fiabiliser la livraison Docker (issue #39, PRD §11.2, AGENTS §2 et §9) :
image Next.js `standalone` construite et démarrée en une commande (`docker compose up --build`),
vérification du conteneur (utilisateur non-root, persistance `localStorage` après rechargement),
ajout d'une CI GitHub Actions minimale sans secret et mise à jour du README.

## Contexte

- `Dockerfile` : build multi-étapes Node 22 Alpine, sortie `standalone`, conteneur `nextjs` (UID 1001).
- `docker-compose.yml` : service `web`, port 3000.
- `next.config.ts` : `output: 'standalone'`, `outputFileTracingRoot`.
- `.dockerignore`, README (mention obsolète du squelette M1).
- `.github/` : `CODEOWNERS` seulement, aucun workflow CI.
- Vérifications locales existantes : `lint`, `typecheck`, `test`, `build`, `test:e2e`.

## Contraintes

- Aucune dépendance ni secret supplémentaires ; `src/` inchangé (lot infra/documentation).
- CI sur `ubuntu-latest`, Node 22, sans secret, déclenchée sur PR/push `develop` et `main`.
- Documentation minimale ; ne pas référencer `npm run balance` tant que le script n'existe pas (#38).
- Ne pas modifier l'image autrement que par des vérifications ou un healthcheck.

## Format attendu

- `.github/workflows/ci.yml` : jobs `quality` (lint, typecheck, test, build), `e2e` (Playwright
  Chromium) et `docker` (build, démarrage, réponse HTTP, utilisateur non-root).
- `docker-compose.yml` : healthcheck HTTP sur le service `web`.
- `.dockerignore` : exclusion des artefacts de tests et de build.
- `README.md` : démarrage, vérifications, CI et livraison Docker ; suppression de la mention M1.
- Ce fichier avec la vérification consignée.

## Critères d'acceptation

- [x] `docker compose up --build -d --wait` construit l'image et démarre un conteneur `healthy`.
- [x] `GET http://127.0.0.1:3000/` répond 200 et contient l'application (`game-shell`).
- [x] Le conteneur tourne en utilisateur non-root `nextjs` (UID 1001).
- [x] La campagne survit à un rechargement de page dans le conteneur (`localStorage`).
- [x] Le workflow CI est syntaxiquement valide et couvre lint, types, tests, build, e2e et Docker.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e` passent.

## Vérification consignée (2026-12-22)

Environnement : Windows, Docker Desktop 4.41.2 (moteur 28.1.1), Compose v2.36.0, Node 22.16.0.

- `docker compose config --quiet` : OK.
- `docker compose up --build -d --wait` : image `clinique-sous-pression:latest` construite
  (351 Mo), conteneur `clinique-sous-pression` `Healthy`, port `0.0.0.0:3000->3000/tcp`.
- `curl http://127.0.0.1:3000/` : HTTP 200, 11 343 octets, `game-shell` présent.
- `docker compose exec -T web id -u` : `1001` ; `whoami` : `nextjs` ; `docker inspect` :
  `health=healthy`, `user=nextjs`.
- Parcours Playwright (Edge headless) contre le conteneur : `startDay` → `endDay` → `nextDay`
  → briefing `Campagne 2/5`, rechargement de page → toujours `Campagne 2/5`, clé
  `clinique-sous-pression:campagne:v1` présente dans `localStorage`.
- `docker compose down` : conteneur et réseau supprimés.
- Workflow `.github/workflows/ci.yml` : YAML valide (3 jobs : `quality`, `e2e`, `docker`).
- `npm run lint` : OK.
- `npm run typecheck` : OK.
- `npm run test` : 253 tests / 20 fichiers OK.
- `npm run build` : OK (route `/` 24,6 kB, First Load JS 127 kB).
- `npm run test:e2e` : 4 parcours Playwright OK.
