# M6 — KPI de journée et calcul de l’IPC

## Objectif

Exposer les indicateurs de journée dans `KpiView` et calculer l’IPC dans `ScoreBreakdown`, avec des paliers
configurables, la moyenne pondérée 20/25/20/20/15, les pénalités de négligence et la note A–E.

## Contexte

- `docs/prd.md` §6 (piliers, normalisation, agrégation, pénalités, notes)
- `docs/domain-model.md` §8 (indicateurs et traçabilité vers le score)
- `src/domain/contracts/index.ts` — `KpiView`, `ScoreBreakdown`, `ScoreConfig`
- `src/domain/entities/day-counters.ts` — arrivées, consultations, abandons, attente
- `src/domain/systems/queue.ts` — abandons et patience (M5)
- `src/ui/mock/world.ts` — score simplifié provisoire à remplacer

## Contraintes

- TypeScript strict, fonctions pures, aucune mutation des entrées.
- Aucun `Math.random()`, `Date.now()`, `new Date()`, accès DOM, navigateur ou réseau dans `src/domain/`.
- Aucun seuil de score en dur dans une fonction : tout passe par `score.config.ts`.
- Ne pas modifier `src/domain/contracts/index.ts`.
- Les KPI sont bornés : notes 0–100, taux 0–1.
- Le calcul est incrémental : les totaux sont mis à jour par les faits, sans recalcul complet à chaque tick.

## Format attendu

Fichiers produits :

- `src/domain/score/kpis.ts`
- `src/domain/score/score.config.ts`
- `src/domain/score/computeScore.ts`
- `tests/unit/score/kpis.test.ts`
- `tests/unit/score/computeScore.test.ts`
- `docs/adr/0005-score-paliers.md`

API publique minimale :

```ts
computeKpis(totals): KpiView
computeScore(kpis, config?): ScoreBreakdown
normalize(value, thresholds): number
gradeOf(total): Grade
```

## Critères d’acceptation

- [ ] Les KPI sont exposables dans `KpiView` sans transformation côté interface.
- [ ] Les valeurs sont bornées (0–100 ou 0–1 selon le cas).
- [ ] Les cinq piliers à 100 donnent exactement un IPC de 100.
- [ ] La pénalité 0,8 s’applique sous 30 et 0,6 sous 15.
- [ ] Le détail par pilier est exposé pour le HUD.
- [ ] Les bornes sont respectées sur des entrées extrêmes.
- [ ] `npm run lint`, `npm run typecheck`, `npm run test` et `npm run build` passent.
