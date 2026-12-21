# M7 — MVP : une journée jouable

## Objectif

Rendre une journée simulée jouable de bout en bout : arrivées, accueil, file priorisée,
affectations par le joueur, consultations, examens, facturation, départ, fermeture et bilan IPC.
Implémenter l’événement « médecin en retard » (J1, 90 min) et brancher l’interface sur le moteur réel.

## Contexte

- `docs/prd.md` §4 (contrôles), §6 (score), §7.1 (retard médecin), §9 (retours), §11.1 (critères MVP)
- `docs/domain-model.md` §5 (P1–P9), §7 (leviers), §9 (événements), §10 (déterminisme)
- `src/domain/contracts/index.ts` — `Snapshot`, `Action`, `Simulation` (gelé, ajouts uniquement)
- `src/domain/systems/queue.ts`, `consultation.ts`, `arrivals.ts` — briques M4/M5
- `src/domain/score/kpis.ts`, `computeScore.ts` — KPI et IPC M6
- `src/ui/game/GameShell.tsx` et `src/ui/mock/` — écran M1 encore alimenté par le mock

## Contraintes

- TypeScript strict, fonctions pures, aucune mutation partagée dans le domaine.
- Aucun `Math.random()`, `Date.now()`, accès DOM, navigateur ou réseau dans `src/domain/`.
- Aucun seuil métier en dur : durées, tarifs, équipe, salles et événement dans `day.config.ts`.
- Ne pas modifier `src/domain/contracts/index.ts` (contrat gelé).
- Aucun diagnostic médical : le modèle reste organisationnel.
- Déterminisme : même graine + mêmes actions ⇒ même `Snapshot` final.
- L’interface ne lit que `Snapshot` et n’émet que `Action` ; les erreurs du domaine sont affichées, pas masquées.

## Format attendu

Fichiers produits :

- `src/domain/systems/day.config.ts` — configuration de la journée (équipe, salles, équipements, durées, tarifs, événement)
- `src/domain/systems/day.ts` — boucle pure P1–P9 et actions `startDay`, `endDay`, pause/vitesse, affectation, priorité, report, salles, réparation, renfort
- `src/domain/systems/day-snapshot.ts` — projection vers `Snapshot` (KPI et IPC dérivés)
- `src/domain/systems/simulation.ts` — façade `Simulation`
- `src/domain/systems/queue.ts` — ajout de `removeFromQueue`
- `src/domain/systems/consultation.ts` — orientation optionnelle vers `exam`
- `src/engine/game.ts`, `src/engine/store.ts` — store Zustand et boucle côté client
- `src/ui/game/GameShell.tsx`, `src/ui/hud/SidePanel.tsx`, `src/ui/format.ts` — branchement réel, contrôles et bilan
- `e2e/mvp.spec.ts`, `playwright.config.ts` — parcours Playwright
- `tests/unit/systems/day.test.ts`, `tests/unit/engine/game.test.ts` — tests M7

## Critères d’acceptation

- [x] Une journée démarre, fait arriver des patients et se termine à 16:00 ou à la demande du joueur.
- [x] Le joueur affecte un patient à un professionnel compatible ; la consultation aboutit et libère les ressources.
- [x] L’événement « médecin en retard » neutralise Dr Martin pendant 90 minutes au jour 1.
- [x] Les décisions du joueur changent les résultats (patients vus, recettes, IPC).
- [x] Les KPI et l’IPC sont calculés en direct et affichés ; le bilan de fin de journée est visible.
- [x] Même graine et mêmes actions ⇒ même état final ; une autre graine change la journée.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` et `npm run test:e2e` passent.

## Vérification consignée

- `npm run lint` : OK.
- `npm run typecheck` : OK.
- `npm run test` : 206 tests / 17 fichiers, OK.
- `npm run build` : build Next.js production OK.
- `npm run test:e2e` : 1 parcours Playwright (journée complète, affectation, IPC, bilan, rejeu) OK.
