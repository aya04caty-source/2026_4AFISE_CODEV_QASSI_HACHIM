# M10 (suivi #47) — Titres par métriques dédiées et badges de campagne

## Objectif

Solder l'écart PRD §8.2 relevé par la vérification M10 (#42) : attribuer les titres de fin de
journée par écart au profil de référence à partir de mesures dédiées (coordination, résilience,
prudence) et afficher à l'écran de campagne les badges obtenus **et** ceux qui manquent.

## Contexte

- `docs/prd.md` §8.1–8.2 — définitions des métriques, tableau des titres, badges collectionnables
- `docs/verification-m10.md` §3 et §5 (É1) — constat : `chef_orchestre` 200/200 pour Active et
  Prudente, badges manquants non affichés
- `docs/adr/0009-equilibrage-m10.md` — harnais batch, critères §11.2–11.3, dette « titres »
- `src/domain/systems/day.ts`, `day-snapshot.ts`, `day.config.ts`, `day-metrics.ts` (à créer)
- `src/domain/score/computeScore.ts`, `score.config.ts`
- `src/domain/systems/balance.ts`, `scripts/balance.ts`, `tests/unit/systems/balance.test.ts`
- `src/ui/hud/SidePanel.tsx`, `src/ui/format.ts`, `e2e/campaign.spec.ts` (partie QASSI)

## Contraintes

- Domaine pur : aucun `Math.random()`, `Date.now()`, DOM ou réseau ; les nouveaux compteurs ne
  consomment aucun tirage PRNG et ne changent ni l'IPC ni les critères d'équilibrage.
- `src/domain/contracts/index.ts` gelé : aucun ajout n'est nécessaire, les mesures restent internes
  à `DayState` et au calcul de score.
- Aucun seuil en dur : paliers dans `score.config.ts`, seuils de retour à la normale dans
  `day.config.ts`.
- Un fichier par concept, pas de barrel, pas de mutation partagée.
- Partie domaine (HACHIM) et partie interface (QASSI) séparées ; ne pas empiéter sur
  `src/ui/` sans coordination.
- Toute modification de `score.config.ts`/`day.config.ts` impose un nouveau `npm run balance`.

## Format attendu

- `src/domain/systems/day-metrics.ts` — compteurs coordination, suivi résilience par événement,
  fonctions pures (`recordCoordinationSample`, `coordinationRatio`, `waitingPressure`,
  `recordResilienceSample`, `finalizeResilience`, `averageRecoveryMinutes`).
- `src/domain/systems/day.ts` — champs `coordination`, `resilience`, `emergencySpend` dans
  `DayState`, initialisation, échantillonnage en fin de `stepDay`, finalisation dans `closeDay`,
  cumul des dépenses dans `repairEquipment`/`callBackup`.
- `src/domain/systems/day-snapshot.ts` — construction de `ScoreTitleMetrics` depuis l'état.
- `src/domain/score/computeScore.ts` — `computeScore(kpis, titleMetrics, config)` avec les cinq
  groupes du PRD §8.2 et l'argmax des écarts au profil `TITLE_CONFIG.reference`.
- `src/domain/score/score.config.ts` — paliers `resilience`, `budgetUrgence`, `nonConformites`,
  profil de référence.
- Tests : `tests/unit/systems/day-metrics.test.ts`,
  `tests/unit/score/computeScore.test.ts`, `tests/unit/systems/balance.test.ts`,
  `tests/unit/systems/day.test.ts` (dépenses exceptionnelles).
- `scripts/balance.ts` / `docs/balance/` — colonnes et synthèse coordination/résilience/prudence.
- Docs : `docs/adr/0009-equilibrage-m10.md` (addendum #47), `docs/domain-model.md`,
  `docs/verification-m10.md`.
- Partie interface (QASSI) : `SidePanel.tsx` affiche les cinq badges avec obtenus/manquants et
  un test e2e couvre les deux listes.

## Critères d'acceptation

- [x] coordination = `1 − (temps morts + conflits de salle) / temps total personnel`, testée sur
      temps mort, conflit de salle, équipement en panne et personnel indisponible ;
- [x] résilience = délai pic → retour à la normale (`file ≤ 1`, `satisfaction ≥ 70`) par événement
      actif, 0 si jamais dégradé, épisode inachevé clos à la fermeture ; testée ;
- [x] prudence = moyenne marge / budget d'urgence / non-conformités ; testée ;
- [x] titre attribué par argmax des écarts au profil de référence, `journee_noire` si IPC < 40 ;
      un test couvre chacun des cinq titres nominaux ;
- [x] `npm run balance` : les cinq titres nominaux sont atteints et répartis, la passive reste à
      100 % en journée noire, IPC et critères PRD §11.2–11.3 inchangés, sorties déterministes ;
- [x] `npm run lint`, `npm run typecheck`, `npm run test` passent ;
- [x] partie UI #47 : badges obtenus et manquants affichés + test e2e (QASSI, PR #52 ; revue
      croisée demandée à `@aya04caty-source`).

## Vérification consignée — partie interface (QASSI, 25 décembre 2026)

- `src/ui/format.ts` : `NOMINAL_TITLE_IDS` liste les cinq titres nominaux collectionnables
  (`chef_orchestre`, `as_imprevu`, `champion_patients`, `gardien_equipe`, `gestionnaire_prudent`) ;
  `journee_noire`, titre d'échec, est exclue des badges.
- `src/ui/hud/SidePanel.tsx` (bloc `campaign-summary`) : deux groupes de badges, obtenus
  (`data-testid="campaign-earned-titles"`, `badge-earned-<id>`) et manquants
  (`data-testid="campaign-missing-titles"`, `badge-missing-<id>`), avec compteurs `(n/5)` et
  états vides ; l'historique journée par journée reste affiché.
- `src/app/globals.css` : `.campaign-badges`, `.badge-list`, `.title-badge` (obtenu) et
  `.title-badge.missing` (manquant, pointillés gris).
- `e2e/campaign.spec.ts` : nouveau parcours « affiche les badges obtenus et manquants au bilan de
  campagne » (graine par défaut 20261201, 5 journées terminées → 5 × Chef d'orchestre, IPC 40,8) :
  vérifie la visibilité et le libellé du badge obtenu, la présence des quatre badges manquants et
  l'absence de `Journée noire` dans les badges.
- Exécutions : `npm run lint` OK, `npm run typecheck` OK, `npm run test` 271/271 (22 fichiers),
  `npm run build` OK, `npm run test:e2e` 5/5 (Edge headless), `npm run balance` inchangé.
