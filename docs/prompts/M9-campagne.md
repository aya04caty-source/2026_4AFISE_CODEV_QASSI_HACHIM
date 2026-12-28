# M9 — Campagne de cinq journées et états d’échec

## Objectif

Relier cinq journées en campagne avec transmission d’état (trésorerie, réputation, fatigue,
équipement cassé, effectif), rendre effectifs les quatre états d’échec du PRD §6.4, calculer la
note finale avec bonus de progression (PRD §6.6), permettre de rejouer une journée sans écraser
la première réussite, et sauvegarder la campagne en `localStorage`.

## Contexte

- `docs/prd.md` §3 (boucle de jeu, campagne, rejeu), §6.4 (états d’échec), §6.6 (note finale),
  §8.2 (titres de campagne)
- `docs/domain-model.md` §3.5 (Cabinet), §5.3–5.4 (journée et événements M7–M8), §10 (déterminisme)
- `src/domain/contracts/index.ts` — contrat gelé : `Snapshot`, `Action`, `DayStatus`, `KpiView`,
  `ScoreBreakdown` ; ajouts uniquement
- `src/domain/systems/day.ts` — `DayState`, `createDay`, `applyDayAction`, `advanceDay`,
  `closeDay`, journées déterministes
- `src/domain/systems/day-snapshot.ts` — projection `Snapshot`
- `src/domain/events/events.ts` — résultat du contrôle surprise (`majorNonConformities`)
- `src/domain/entities/staff.ts` — `FATIGUE_RISK_THRESHOLD = 80`
- `src/engine/game.ts`, `src/engine/store.ts` — moteur mince, store Zustand
- `src/ui/game/GameShell.tsx`, `src/ui/hud/SidePanel.tsx` — briefing, bilan, rejeu
- `docs/adr/0006-journee-pilotee-par-actions.md`, `docs/adr/0007-evenements-et-reparations.md`

## Contraintes

- TypeScript strict, fonctions pures, aucune mutation partagée dans le domaine.
- Aucun `Math.random()`, `Date.now()`, DOM, navigateur, `localStorage` ou réseau dans
  `src/domain/` (ESLint) : la persistance est un adaptateur injecté dans le moteur.
- Tous les seuils, délais, coûts et pondérations dans des configurations typées.
- Contrat gelé : ajouts uniquement, relus par les deux membres. Ne rien renommer ni supprimer.
- Déterminisme : même graine + mêmes actions ⇒ même campagne, journées incluses.
- Aucun diagnostic ni contenu médical ; uniquement des parcours organisationnels.
- L’interface ne lit que `Snapshot` et n’émet que des `Action`.

## Format attendu

- `src/domain/contracts/index.ts` — ajouts M9 : `CampaignStatus`, `CampaignFailureKind`,
  `CampaignFailureView`, `CampaignDayView`, `CampaignView`, `Snapshot.campaign?`, actions
  `nextDay` et `replayDay`
- `src/domain/systems/campaign.config.ts` — configuration typée de la campagne et des échecs
- `src/domain/systems/campaign.ts` — état de campagne, transmission (`DayCarryOver`), échecs,
  rejeu/première réussite, note/bonus, sérialisation, façade `Simulation`
- `src/domain/systems/day.ts` — `streamSeed`, `DayCarryOver` (montants, fatigue, absents,
  équipements), compteur `majorNonConformities`, repli de rôle pour le médecin en retard
- `src/domain/events/events.config.ts` — `staffRole` de repli pour `retard_medecin`
- `src/engine/game.ts`, `src/engine/store.ts` — simulation de campagne, sauvegarde/restauration
  `localStorage` via `GameStorage`
- `src/ui/game/GameShell.tsx`, `src/ui/hud/SidePanel.tsx`, `src/ui/format.ts`,
  `src/app/globals.css` — progression J1→J5, bilan de campagne, écran d’échec explicatif,
  rejeu libre signalé, titres obtenus, conservation du rejeu
- `tests/unit/systems/campaign.test.ts`, `tests/unit/engine/game.test.ts` — tests M9
- `e2e/campaign.spec.ts` — parcours campagne et rejeu
- `docs/adr/0008-campagne-echecs-rejeu.md`, `docs/domain-model.md` §5.5

## Critères d’acceptation

- [x] Cinq journées s’enchaînent de J1 à J5 avec transmission de la trésorerie, de la réputation,
      de la fatigue, des absences et des équipements cassés.
- [x] Chaque état d’échec du PRD §6.4 est détecté à son seuil : faillite < −5 000 €, 2 démissions,
      erreurs > 15 % sur 2 jours consécutifs, 3 non-conformités majeures.
- [x] Un échec arrête la campagne, affiche une explication et permet de rejouer la journée depuis
      son point de départ.
- [x] Rejouer une journée déjà réussie ne modifie ni l’historique, ni la note, ni la transmission
      suivante : seule la première réussite compte.
- [x] La note finale = moyenne des IPC journaliers réussis + bonus de progression dans [0 ; +5].
- [x] Même graine + mêmes actions ⇒ même état de campagne à chaque tick.
- [x] La campagne est sauvegardée et restaurée depuis `localStorage` ; une sauvegarde corrompue
      est ignorée.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` et `npm run test:e2e`
      passent.

## Vérification consignée

- `npm run lint` : OK.
- `npm run typecheck` : OK.
- `npm run test` : 253 tests / 20 fichiers, OK (dont 23 tests campagne dans
  `tests/unit/systems/campaign.test.ts` et 10 tests moteur dans `tests/unit/engine/game.test.ts`,
  incluant transmission, rejeu/première réussite, 4 échecs et bornes, note/bonus, déterminisme et
  sérialisation).
- `npm run build` : build Next.js production OK (route `/` 24,6 kB, First Load JS 127 kB).
- `npm run test:e2e` : 4 parcours Playwright OK (journée complète M7 ; panne ECG J3 M8 ;
  progression J1→J2 avec transmission et restauration `localStorage` ; rejeu libre sans
  modification de la campagne).
