# ADR-0006 — Journée pilotée par actions et moteur en façade

## Contexte

M7 doit rendre une journée jouable de bout en bout. Le domaine possède déjà les briques
(entités, arrivées, file, consultation, KPI, score) et le contrat expose `Simulation`
(`getSnapshot`, `dispatch`, `advance`). L’interface M1 lit encore un mock local.

## Décision

- **Boucle pure dans le domaine** : `src/domain/systems/day.ts` détient un `DayState`
  sérialisable et expose `createDay`, `applyDayAction`, `advanceDay`, `closeDay`. Les flux
  PRNG et les identifiants sont sauvés/restaurés à chaque pas : le déterminisme ne dépend
  que de la graine et des actions. `simulation.ts` enveloppe cette boucle derrière le contrat
  `Simulation` et `day-snapshot.ts` projette l’état vers `Snapshot` (KPI et IPC dérivés).
- **Aucune affectation automatique** : le joueur choisit quel patient en attente est pris en
  charge par quel professionnel (`assignPatient`). C’est le levier central du jeu.
- **`reprioritize.position` = priorité 1–5** : le contrat nomme le champ `position` ; il est
  interprété comme la priorité métier (1 = plus urgent), ce qui réordonne la file selon la
  règle M5 (priorité, ancienneté, insertion).
- **Moteur mince en façade** : `src/engine/game.ts` détient l’instance `Simulation` et publie
  le `Snapshot` dans un store Zustand. Il ne contient aucune règle métier ; il intercepte les
  `InvariantError` pour les exposer à l’interface sans corrompre la partie.
- **Le mock M1 est supprimé** : `GameShell` consomme le moteur réel et émet des `Action`.

## Conséquences

- Une journée est testable headless (domaine), pilotable par store (moteur) et jouable (UI).
- Les événements suivants (M8) s’ajoutent dans la boucle de journée via `day.config.ts`/`day.ts`.
- La persistance `localStorage` et la campagne multi-journées restent hors M7 (M9) ; l’état
  interne de `day.ts` est déjà sérialisable pour cette échéance.
- L’interface doit présenter les erreurs d’action (rôle incompatible, professionnel occupé,
  équipement indisponible) au lieu de les ignorer.

## Alternatives

- **Affectation automatique par les médecins libres** : pratiquée par le mock M1, elle retire
  la décision centrale du joueur ; rejetée.
- **Règles métier dans le store Zustand** : aurait dupliqué le domaine et cassé la règle de
  dépendance ; rejetée.
- **Conserver le mock en parallèle** : source de confusion et de divergence avec le domaine ;
  rejetée.
