# Prompt — M1 · socle applicatif et interface (QASSI)

> Prompt structuré ayant encadré la session de co-développement du 8 décembre 2026.
> Archivé conformément à `AGENTS.md` §9.1 : la démarche doit être traçable dans le dépôt.

## Objectif

Mettre en place le socle technique de l'application (Next.js, TypeScript strict, ESLint
d'architecture, Vitest, Docker) puis livrer les issues UI de M1 (`#10`, `#11`, `#12`, `#13`) :
un écran de jeu fonctionnel alimenté par un mock conforme au contrat.

## Contexte

Fichiers fournis et cités à l'agent :

- `AGENTS.md` (architecture en 3 couches, interdits du domaine, définition de « terminé »)
- `docs/adr/0002-stack.md`, `docs/adr/0003-moteur-pur.md`
- `docs/prd.md` §4 (contrôles), §6 (score), §9 (retour au joueur)
- `docs/domain-model.md` §3 (entités), §5 (processus)
- `src/domain/contracts/index.ts` (contrat `Snapshot` / `Action` / `ScoreBreakdown`)

Le moteur (HACHIM) n'est pas encore disponible : l'interface doit donc se développer
**sans dépendre de lui**.

## Contraintes

- `src/ui/**` et `src/app/**` uniquement ; ne rien modifier dans `src/domain/**`
  hormis le contrat, qui est **gelé**.
- L'interface ne lit que des `Snapshot` et n'émet que des `Action`.
- Aucune dépendance de jeu vidéo (Phaser, PixiJS) : Canvas 2D natif (ADR-0002).
- Pas de bibliothèque de styles ; CSS global, pas de configuration supplémentaire.
- TypeScript strict, `noUncheckedIndexedAccess`.
- Les règles d'architecture de l'ADR-0003 doivent être **appliquées par ESLint**, pas seulement documentées.
- Le mock doit être **déterministe** et supprimable sans réécrire l'interface.

## Format attendu

| Fichier | Rôle |
|---|---|
| `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts` | socle |
| `Dockerfile`, `docker-compose.yml`, `.dockerignore` | déploiement |
| `src/app/{layout,page}.tsx`, `src/app/globals.css` | coquille Next |
| `src/ui/canvas/{layout,draw}.ts`, `src/ui/canvas/CabinetCanvas.tsx` | rendu 2D |
| `src/ui/hud/SidePanel.tsx`, `src/ui/game/GameShell.tsx` | HUD et écran de jeu |
| `src/ui/mock/{random,world,advanceMock}.ts` | mock conforme au contrat |
| `src/ui/mock/advanceMock.test.ts` | test de déterminisme |

## Critères d'acceptation

- [x] `npm run typecheck` → 0 erreur
- [x] `npm run lint` → 0 erreur
- [x] `npm run test` → 6 tests verts (déterminisme du mock, parcours patient)
- [x] `npm run build` → build de production réussi
- [x] la page se rend en HTTP 200 et contient le panneau de score
- [ ] vérification visuelle dans le navigateur (à faire par QASSI)

## Vérification consignée

| Commande | Résultat |
|---|---|
| `npx tsc --noEmit` | 0 erreur |
| `npx eslint .` | 0 erreur |
| `npx vitest run` | 6/6 tests passés |
| `npm run build` | compilé, 4 pages statiques, 103 kB de JS partagé |
| `next start -p 3100` + requête HTTP | 200, 7 855 octets, titre et panneau présents |
