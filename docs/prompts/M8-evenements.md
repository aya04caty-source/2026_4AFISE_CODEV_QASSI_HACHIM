# M8 — Événements et équipements

## Objectif

Faire des cinq événements du PRD §7 de véritables modifications de l’état simulé, combinables et
déterministes : vague de grippe, panne de l’ECG, médecin en retard, contrôle surprise, patient
mystère ; ajouter les réparations payantes avec délai et les combinaisons J4/J5.

## Contexte

- `docs/prd.md` §5 (coûts), §7 (catalogue, combinaisons, reproductibilité), §9.1 (bandeau d’événement)
- `docs/domain-model.md` §5.3–5.4 (journée, événements), §9 (modificateurs), §10 (déterminisme)
- `src/domain/contracts/index.ts` — `EventKind` (dont `controle_ars`), `Action.repairEquipment`,
  `Snapshot.activeEvents`, `Snapshot.equipment` (gelé, aucune modification)
- `src/domain/systems/day.ts` — boucle M7 P1–P9 et `DayState` sérialisable
- `src/domain/core/random.ts` — flux PRNG nommés (ADR-0004)
- `src/domain/entities/equipment.ts` — `breakEquipment`, `tickEquipmentRepair`, `restoreEquipment`
- `src/domain/systems/consultation.ts` — durée de consultation

## Contraintes

- TypeScript strict, fonctions pures, aucune mutation partagée dans le domaine.
- Aucun `Math.random()`, `Date.now()`, DOM, navigateur ou réseau dans `src/domain/` (ESLint).
- Tous les seuils, délais, coûts et multiplicateurs dans une configuration typée, pas en dur.
- Ne pas modifier `src/domain/contracts/index.ts`.
- Aucun diagnostic médical : le patient mystère reste un parcours organisationnel.
- Déterminisme : flux PRNG `events` sérialisé dans `DayState`, même graine + mêmes actions ⇒ même état.
- L’interface ne lit que `Snapshot` et n’émet que des `Action`.

## Format attendu

- `src/domain/events/events.config.ts` — catalogue, calendrier, combinaisons, réglages M8
- `src/domain/events/events.ts` — tirage/planification déterministe et évaluation du contrôle
- `src/domain/entities/equipment.ts` — `scheduleEquipmentRepair`
- `src/domain/systems/consultation.ts` — `extraDurationMinutes`
- `src/domain/systems/day.config.ts` — configuration événements et délai de réparation
- `src/domain/systems/day.ts` — planification, déclenchement, effets, fin d’événements, réparation
- `src/ui/hud/SidePanel.tsx`, `src/ui/game/GameShell.tsx`, `src/app/globals.css` — équipements,
  réparation, durée restante des événements, sélection de journée de démonstration
- `tests/unit/events/events.test.ts`, `tests/unit/systems/day-events.test.ts`,
  `tests/unit/entities/equipment.test.ts`, `tests/unit/systems/day.test.ts` — tests M8
- `e2e/mvp.spec.ts` — parcours panne ECG / réparation
- `docs/adr/0007-evenements-et-reparations.md`, `docs/domain-model.md` §5.4

## Critères d’acceptation

- [x] Les cinq événements se déclenchent à leur heure planifiée et modifient l’état simulé.
- [x] La vague de grippe multiplie les arrivées, allonge les consultations et alourdit l’attente.
- [x] La panne ECG rend `ecg-1` indisponible et bloque les examens qui en dépendent.
- [x] Le contrôle surprise évalue rétroactivement les 4 h précédentes et ajuste la réputation.
- [x] Le patient mystère est injecté et route vers le technicien et le laboratoire.
- [x] La réparation coûte 50 €, prend 30 min et refuse un double paiement inutile.
- [x] J4 tire 2 événements combinés, J5 une combinaison + un 3e distinct, de façon reproductible.
- [x] Même graine + mêmes actions ⇒ même état final ; une autre graine change le tirage libre.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` et `npm run test:e2e` passent.

## Vérification consignée

- `npm run lint` : OK.
- `npm run typecheck` : OK.
- `npm run test` : 223 tests / 19 fichiers, OK (dont 6 tests catalogue/contrôle, 11 tests
  d’intégration journée/événements et 1 test de réparation planifiée).
- `npm run build` : build Next.js production OK.
- `npm run test:e2e` : 2 parcours Playwright OK (journée complète M7 ; panne ECG J3, réparation
  payante et refus de double paiement M8).
