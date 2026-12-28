# M10 — Équilibrage mesuré et livraison du harnais batch

## Objectif

Implémenter `npm run balance` : un simulateur batch **déterministe et headless** comparant au moins
trois stratégies (passive, active, prudente) sur 20 graines et la campagne complète J1→J5, produire
un CSV exploitable et une synthèse chiffrée dans `docs/`, corriger les artefacts de score qui
rendaient l’inaction récompensée, créer un arbitrage réel entre stratégies et vérifier les critères
PRD §11.2–11.3.

## Contexte

- `docs/prd.md` §5 (leviers et coûts), §6 (score et paliers), §11.2–11.3 (critères d’équilibrage)
- `docs/domain-model.md` §7 (leviers), §8 (KPI et traçabilité), §9 (événements)
- `src/domain/systems/day.ts`, `day.config.ts` — journée, actions, fatigue, coûts de renfort/réparation
- `src/domain/systems/campaign.ts`, `campaign.config.ts` — campagne J1→J5, échecs, transmission
- `src/domain/score/kpis.ts`, `computeScore.ts`, `score.config.ts` — KPI, IPC et titres
- `docs/adr/0005-score-paliers.md`, `0007-evenements-et-reparations.md`, `0008-campagne-echecs-rejeu.md`
- `docs/prompts/M9-campagne.md` — modèle de structuration et de vérification

## Contraintes

- Domaine pur et déterministe : aucun `Math.random()`, `Date.now()`, DOM, `localStorage` ni réseau
  dans `src/domain/` ; pas de nouvelle dépendance.
- Tous les seuils, coûts, paliers et pondérations restent dans les configurations typées.
- Contrat `src/domain/contracts/index.ts` gelé : aucun renommage ni ajout nécessaire ici.
- Aucun contenu médical ; uniquement des parcours et arbitrages organisationnels.
- Sorties par défaut : `docs/balance/resultats-m10.csv` et `docs/balance/synthese-m10.md`.
- Ne pas écraser les travaux de la PR #43 (Docker/CI/README non fusionnée).

## Format attendu

- `src/domain/systems/balance.config.ts` — paramètres typés du harnais (graines, seuils des stratégies)
- `src/domain/systems/balance.ts` — stratégies déterministes, exécution de campagne, agrégations,
  `dominantStrategies`, `strategiesLeadingEveryDay`, `passiveClearlyLosing`
- `scripts/balance.ts` — CLI `npm run balance` (options `--seeds`, `--base-seed`, `--out`, `--summary`)
- `package.json` — script `balance` (réutilise `vite-node`, déjà présent via Vitest)
- `src/domain/score/kpis.ts`, `computeScore.ts`, `score.config.ts`,
  `src/domain/systems/day.config.ts` — corrections d’équilibrage
- `tests/unit/systems/balance.test.ts`, mises à jour `tests/unit/score/kpis.test.ts` et
  `computeScore.test.ts`
- `docs/balance/resultats-m10.csv`, `docs/balance/synthese-m10.md`
- `docs/adr/0009-equilibrage-m10.md`, `docs/domain-model.md`, `docs/adr/0007-evenements-et-reparations.md`

## Critères d’acceptation

- [x] `npm run balance` exécute 20 graines × 3 stratégies sur la campagne complète J1→J5, sans
      navigateur.
- [x] Même graine + même stratégie ⇒ résultats strictement identiques ; deux exécutions produisent
      des fichiers identiques (SHA-256).
- [x] La stratégie passive est clairement perdante : IPC moyen 16,6 contre 82,8 (Active) et 83,7
      (Prudente), 0 patient vu, 0 sur Accès/Qualité/Satisfaction, 5 échecs sur 20.
- [x] Aucune stratégie ne domine sur tous les piliers : Prudente mène Accès/Qualité/Satisfaction,
      Active la Viabilité, Passive le Bien-être.
- [x] Aucune stratégie n’est en tête sur toutes les journées : J1 Active/Prudente, J2 Active,
      J3–J5 Prudente (PRD §11.3).
- [x] Les corrections sont dans les configurations typées et consignées dans l’ADR-0009.
- [x] Le CSV contient une ligne par campagne × journée (300 lignes, 29 colonnes) et la synthèse
      chiffrée couvre IPC, taux d’échec, piliers, journées, titres et non-conformités.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` et `npm run test:e2e`
      passent.

## Vérification consignée

- `npm run lint` : OK.
- `npm run typecheck` : OK.
- `npm run test` : 260 tests / 21 fichiers, OK (dont 5 tests du harnais dans
  `tests/unit/systems/balance.test.ts`, 6 tests KPI et 11 tests score).
- `npm run balance` : 20 graines × 3 stratégies ; CSV 300 lignes + synthèse générés ; deux
  exécutions consécutives identiques (SHA-256 CSV `7BCCFA85…`, Markdown `B529BF10…`).
- `npm run build` : build Next.js production OK (route `/` 24,6 kB, First Load JS 127 kB).
- `npm run test:e2e` : 4 parcours Playwright OK (campagne J1→J2 avec transmission et sauvegarde,
  rejeu libre, journée complète M7, panne ECG J3/réparation payante).
