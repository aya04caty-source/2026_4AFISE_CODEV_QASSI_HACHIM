# M5 — File d’attente priorisée et abandon par patience

## Objectif

Implémenter le processus P4 du domaine : une file d’attente stable, ordonnée par priorité croissante puis
par ancienneté, avec décroissance de la patience, abandon à patience nulle et reprorisation par action joueur.

## Contexte

- `docs/domain-model.md` §3.1 (Patient), §4 (Priorité, Tick) et §5 (P4 — File d’attente)
- `docs/prd.md` — action « Changer la priorité dans la file »
- `src/domain/contracts/index.ts` — `PatientId`, `Priority`, `Tick`
- `src/domain/entities/patient.ts` — `Patient`, `assertPatientInvariants`, `waitPatient`
- `src/domain/entities/day-counters.ts` — `DayCounters`, `recordAbandon`
- `tests/unit/systems/parcours.test.ts` — parcours headless M4

## Contraintes

- TypeScript strict, fonctions pures, aucune mutation des entrées.
- Aucun `Math.random()`, `Date.now()`, `new Date()`, accès DOM, navigateur ou réseau dans `src/domain/`.
- Ne pas modifier `src/domain/contracts/index.ts`.
- Ordre : priorité croissante (1 = plus urgent), puis ancienneté, puis ordre d’insertion.
- Le tri doit être stable à priorité et ancienneté égales.
- Un patient dont la patience atteint zéro passe en `left`, quitte la file et incrémente le compteur d’abandons.
- La file ne dépend ni de React, ni de Next, ni de l’interface.

## Format attendu

Fichiers produits :

- `src/domain/systems/queue.ts`
- `tests/unit/systems/queue.test.ts`

API publique minimale :

```ts
createQueue(): PatientQueue
enqueue(queue, patient, waitingSince): PatientQueue
dequeue(queue): DequeueResult
peek(queue): QueuedPatient | undefined
reprioritize(queue, patientId, priority): PatientQueue
advanceQueue(queue, minutes, counters): QueueAdvanceResult
```

## Critères d’acceptation

- [ ] Un patient prioritaire passe devant un patient moins urgent plus ancien.
- [ ] À priorité égale, le patient le plus ancien passe en premier.
- [ ] À priorité et ancienneté égales, l’ordre d’insertion est conservé.
- [ ] `reprioritize` réordonne la file sans muter les patients d’origine.
- [ ] La patience décroît pendant l’attente et l’attente cumulée est mise à jour.
- [ ] À patience zéro, le patient est retiré de la file et `counters.abandoned` est incrémenté.
- [ ] Les durées et ticks invalides sont refusés.
- [ ] `npm run lint`, `npm run typecheck`, `npm run test` et `npm run build` passent.
