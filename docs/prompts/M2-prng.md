# Prompt — M2 · PRNG seedé et tests de reproductibilité

> Prompt structuré de la session du 15 décembre 2026, archivé conformément à `AGENTS.md` §10.1.

## Objectif

Implémenter le générateur pseudo-aléatoire du domaine, fondation déterministe de toute la simulation,
et le couvrir par des tests de reproductibilité et de distribution.

## Contexte

Fichiers fournis et cités :

- `docs/adr/0003-moteur-pur.md` — déterminisme, interdiction de `Math.random()` / `Date.now()`
- `docs/domain-model.md` §4 et §7 — graine 32 bits, tick, aléas reproductibles
- `src/domain/contracts/index.ts` — type `Seed`
- `src/ui/mock/random.ts` — hash temporaire du mock M1, à remplacer par le PRNG du domaine
- `AGENTS.md` §3, §8 — architecture, définition de « terminé »

Branche : `feat/domain-engine`, mise à jour depuis `develop` (`0aa5a80`).

## Contraintes

- `src/domain/core/` uniquement pour le code ; tests dans `tests/unit/core/`.
- Aucune dépendance React, Next, DOM, `Math.random()`, `Date.now()`.
- TypeScript strict avec `noUncheckedIndexedAccess`.
- API injectable, sérialisable pour `localStorage`, sans état global.
- Pas de barrel, un fichier par concept.
- Une PR courte (< 400 lignes) ; l'horloge et les identifiants feront l'objet d'une PR suivante.

## Format attendu

| Fichier | Rôle |
|---|---|
| `src/domain/core/random.ts` | `createRandom`, `restoreRandom`, interface `Random`, `RandomState` |
| `tests/unit/core/random.test.ts` | reproductibilité, flux, distribution, validation |
| `vitest.config.ts` | inclure `tests/**/*.test.ts` |
| `docs/adr/0004-prng-flux.md` | décision : mulberry32 + flux nommés |

## Critères d'acceptation

- [x] Deux instances de même graine produisent la même suite.
- [x] Des graines ou étiquettes différentes produisent des suites différentes.
- [x] `fork()` est indépendant de l'avancement du parent.
- [x] `save()` / `restoreRandom()` reprennent la suite au tirage près.
- [x] Une séquence de référence est verrouillée par un test.
- [x] Distribution grossière vérifiée : `[0, 1)`, moyenne ≈ 0,5, déciles équilibrés.
- [x] `nextInt` respecte les bornes incluses ; entrées invalides refusées.
- [x] `npm run lint`, `npm run typecheck`, `npm run test` passent.

## Vérification consignée

| Commande | Résultat |
|---|---|
| `npm run typecheck` | 0 erreur |
| `npm run lint` | 0 erreur (règles d'architecture actives) |
| `npm run test` | 22/22 tests verts, dont 16 pour le PRNG |
| Séquence de référence | `0.4354626217391342, 0.39886189019307494, …` pour la graine `20261201` |
