# ADR-0009 — Équilibrage M10 : harnais batch, KPI honnêtes et arbitrage chiffré

- **Statut** : accepté (vérification M10 — PR #44 et #42 ; addendum titres #47, domaine PR #51, interface PR #52)
- **Date** : 2026-12-22, addendum 2026-12-24, complément interface 2026-12-25
- **Décideurs** : QASSI, HACHIM

## Contexte

M10 doit rendre l’équilibrage **mesurable** (PRD §11.2–11.3, AGENTS §12) : simuler au moins trois
stratégies sur plusieurs graines et la campagne complète J1→J5, vérifier que la passive est clairement
perdante et qu’aucune stratégie ne domine sur tous les piliers ni sur toutes les journées, puis
consigner les corrections dans un ADR.

Premier constat sur 20 graines avec la configuration M9 :

- **Passive** : IPC moyen 43,6 avec 0 patient vu, 35,3 abandons/jour, mais **qualité 100** (taux
  d’erreur 0 sur 0 consultation) et **satisfaction 100** (aucun échantillon de satisfaction). Ces
  artefacts masquaient le coût réel de l’inaction.
- **Titres** : `chef_orchestre` attribué 295 jours sur 300, car la coordination dérivait de
  l’occupation instantanée de la salle d’attente, toujours nulle à la fermeture.
- **Active vs Prudente** : la prudente était strictement meilleure (81,8 contre 79,6 d’IPC), sans
  arbitrage réel : les réparations (50 €) et renforts (150 €) étaient négligeables face aux paliers
  de viabilité (marge ≥ 1 000 000 centimes, trésorerie ≥ 3 000 000 centimes).
- **Échecs** : aucune campagne active n’échouait (0/20) faute de pression sur la fatigue.

## Décision

1. **Harnais headless pur** — `src/domain/systems/balance.ts` et `balance.config.ts` portent les
   trois stratégies déterministes (`passive`, `active`, `prudent`), la planification d’actions et les
   agrégations ; `scripts/balance.ts` (exécuté par `npm run balance` via `vite-node`) sérialise le
   CSV et la synthèse Markdown. Aucune dépendance navigateur, aucun hasard hors graines.
2. **Satisfaction honnête** — dans `computeKpis`, chaque abandon compte comme un échantillon de
   satisfaction à 0 (`satisfactionSamples += abandoned`). Sans échantillon, la valeur neutre reste
   100 uniquement pour une journée sans patient.
3. **Qualité non récompensée sans soin** — dans `computeScore`, `patientsSeen === 0` donne une
   qualité de 0 : un taux d’erreur nul sur aucune consultation ne démontre rien.
4. **Paliers de viabilité recalibrés** sur les montants réels d’une journée
   (`src/domain/score/score.config.ts`) :
   - `margeJour` : `-5 000 € → 0`, `0 → 50`, `500 € → 65`, `1 000 € → 80`, `1 500 € → 100` ;
   - `tresorerie` : `-5 000 € → 0`, `0 → 40`, `5 000 € → 60`, `10 000 € → 80`, `15 000 € → 100`.
5. **Leviers payants et fatigue** — `repairCost = 20 000` centimes (200 €),
   `backupCost = 50 000` centimes (500 €), `fatigue.busyPerMinute = 0.063`. La stratégie active
   (tout au débit, sans rotation ni dépense) subit ainsi un risque d’effondrement d’équipe, tandis
   que la prudente paie ses renforts et réparations en viabilité.
6. **Vérifications automatiques** — `strategiesLeadingEveryDay` complète `dominantStrategies` et
   `passiveClearlyLosing` ; la synthèse affiche taux d’échec, non-conformités, piliers, journées et
   titres. Les titres restent ceux de l’implémentation provisoire M6 (ADR-0005) dans cette PR ;
   ils sont repris par l’addendum #47 ci-dessous.

## Résultats de référence (20 graines, J1→J5, `npm run balance`)

Graines `20261222` à `22251073` (pas `104729`), résultats complets dans
`docs/balance/resultats-m10.csv` et `docs/balance/synthese-m10.md`.

| Stratégie | Terminées | Échecs | IPC moyen | Accès | Qualité | Satisfaction | Viabilité | Bien-être |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Passive | 15/20 | 5 retraits d’agrément | 16,6 | 0,0 | 0,0 | 0,0 | 65,0 | 97,6 |
| Active | 18/20 | 2 effondrements d’équipe | 82,8 | 85,1 | 74,8 | 84,0 | **87,3** | 90,2 |
| Prudente | 19/20 | 1 retrait d’agrément | **83,7** | **88,7** | **76,4** | **86,0** | 80,1 | 93,1 |

- **Passive clairement perdante** : écart d’IPC de 66,2 points face à la moins bonne des stratégies
  actives ; 0 patient vu, 35,3 abandons/jour, 3 piliers à 0.
- **Aucune domination sur les piliers** : la prudente mène accès, qualité et satisfaction ; l’active
  mène la viabilité ; la passive mène le bien-être (elle ne fatigue personne).
- **Aucune domination sur les journées** : J1 à égalité Active/Prudente, J2 Active (renforts payés
  par la prudente pendant la vague de grippe), J3 à J5 Prudente.
- **Déterminisme** : deux exécutions successives de `npm run balance` produisent des fichiers
  identiques au hash SHA-256 près.

## Conséquences

**Positives**

- L’équilibrage devient une mesure reproductible, versionnée dans `docs/balance/`.
- L’inaction est sanctionnée par les KPI eux-mêmes, sans règle arbitraire.
- Les coûts des leviers sont assez élevés pour créer un arbitrage visible entre viabilité et
  accès/qualité/satisfaction/bien-être.
- Les tests unitaires couvrent le déterminisme, la passivité, les stratégies et les critères PRD.

**Négatives / coûts**

- La stratégie prudente reste légèrement devant en IPC moyen (83,7 contre 82,8) et gagne 3 jours sur
  5 : l’équilibre est conforme au PRD §11.3, mais resserré. Un réglage futur pourra renforcer le
  coût des renforts ou la difficulté des journées J4–J5.
- Les titres ne sont pas rééquilibrés dans cette PRD : leur attribution demande des compteurs de
  temps morts/conflits en journée, hors périmètre de l’issue #38 (traité par l’addendum #47).
- Toute modification ultérieure de `score.config.ts`, `day.config.ts` ou `balance.config.ts` doit
  être suivie d’un nouveau `npm run balance` pour vérifier ces critères.

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| Forcer un IPC nul pour la passive dans `computeScore` | règle arbitraire ; les KPI réels (0 vu, abandons) doivent produire la sanction |
| Garder les paliers de viabilité à 1 000 €/3 000 € | les leviers payants restaient gratuits en pratique |
| Supprimer la rotation de la prudente | efface l’arbitrage fatigue/viabilité et rend la stratégie triviale |
| Corriger les titres dans le même lot | nécessite de nouvelles mesures d’état ; traité séparément par #47 |
| Tester l’équilibrage dans Playwright | lent et dépendant du rendu ; le domaine pur suffit (ADR-0003) |

---

## Addendum #47 — titres attribués par les métriques du PRD §8.1

**Date :** 2026-12-24, complété le 2026-12-25 pour la partie interface (PR #52). **Périmètre :**
issue #47 — domaine (PR #51) et interface (badges obtenus et manquants, QASSI). Les résultats
d’IPC, d’échecs et de piliers ci-dessus sont **inchangés** : seules les métriques de titre et
l’attribution changent.

### Décision

1. **Mesures dédiées, sans toucher au contrat gelé** — `src/domain/systems/day-metrics.ts` ajoute
   des compteurs purs, sans tirage PRNG, intégrés à `DayState` (`coordination`, `resilience`,
   `emergencySpend`) et échantillonnés à chaque minute de `stepDay`, finalisés par `closeDay` :
   - **Coordination** : à chaque minute, pour chaque professionnel disponible et sans patient, on
     ajoute 1 minute-personnel ; c’est un **temps mort** si un patient en file est éligible à son
     rôle et à son équipement et qu’une salle admissible est ouverte et libre, un **conflit de
     salle** si un patient éligible attend mais qu’aucune salle admissible n’est disponible.
     Ratio = `1 − (temps morts + conflits de salle) / minutes-personnel disponibles`, borné à
     `[0, 1]` et multiplié par 100 pour la métrique de score.
   - **Résilience** : pour chaque événement actif, on suit la pression
     `file + (100 − satisfaction moyenne en file) / 100` ; la situation est normale si
     `file ≤ 1` et `satisfaction ≥ 70` (`DAY_CONFIG.resilience`). On mémorise le pic pendant
     l’événement, puis le délai (en minutes) entre ce pic et le premier retour à la normale. Un
     événement absorbé sans dégradation coûte 0 minute ; un rétablissement inachevé court jusqu’à
     `closeDay`. La métrique est la moyenne des délais (0 si aucun événement) passée dans les
     paliers `resilience` de `SCORE_CONFIG` (`0 → 100`, `30 → 75`, `60 → 50`, `240 → 0`).
   - **Prudence** : moyenne de trois composantes — marge réalisée (`margeJour`), dépenses
     exceptionnelles de la journée (`repairCost = 200 €`, `backupCost = 500 €`, cumulées dans
     `emergencySpend`, paliers `budgetUrgence`) et échecs au contrôle surprise
     (`majorNonConformities`, paliers `nonConformites`).
2. **Attribution par écart au profil de référence** — `computeScore(kpis, titleMetrics, config)` :
   `chef_orchestre = coordination`, `as_imprevu = resilience`,
   `champion_patients = (acces + satisfaction) / 2`, `gardien_equipe = bienEtre`,
   `gestionnaire_prudent = (viabilite + prudence) / 2`. Chaque candidat est comparé au profil
   `TITLE_CONFIG.reference` (70 pour chacun, soit un profil neutre de référence) et le titre est
   l’argmax des écarts ; `journee_noire` reste prioritaire si `IPC < 40`. Les métriques exposées
   dans `ScoreBreakdown.metrics` restent sur 0–100.
3. **Vérifications** — `src/domain/systems/balance.ts` expose les métriques moyennes et le CSV
   gagne les colonnes `coordination`, `resilience`, `prudence` ; `tests/unit/systems/day-metrics.test.ts`
   couvre les compteurs (temps morts, conflits, équipement en panne, pression, rétablissement,
   épisode inachevé), `tests/unit/score/computeScore.test.ts` les cinq titres, et
   `tests/unit/systems/balance.test.ts` vérifie que les cinq titres nominaux sont atteints sur
   le harnais et que la passive reste en journée noire.

### Résultats (20 graines × 3 stratégies × J1→J5, `npm run balance`)

| Stratégie | Chef d’orchestre | As de l’imprévu | Champion des patients | Gardien de l’équipe | Gestionnaire prudent | Journée noire |
|---|---:|---:|---:|---:|---:|---:|
| Passive | 0 | 0 | 0 | 0 | 0 | 100 |
| Active | 64 | 24 | 2 | 0 | 10 | 0 |
| Prudente | 26 | 38 | 4 | 31 | 1 | 0 |

| Stratégie | Coordination | Résilience | Prudence |
|---|---:|---:|---:|
| Passive | 40,5 | 7,6 | 75,1 |
| Active | 97,8 | 59,1 | 87,2 |
| Prudente | 94,8 | 64,8 | 80,6 |

Les cinq titres nominaux sont attribués (Chef d’orchestre 90, As de l’imprévu 62, Champion des
patients 6, Gardien de l’équipe 31, Gestionnaire prudent 11) et la passive reste à 100 % en journée
noire. La répartition reflète les arbitrages : la prudente privilégie la résilience et le
bien-être, l’active la coordination et la prudence budgétaire.

### Conséquences

- La limite « titres non rééquilibrés » de l’ADR est levée côté domaine ; les critères IPC des
  sections précédentes restent valides.
- Toute modification future de `day-metrics.ts`, `score.config.ts`, `day.config.ts` ou
  `balance.config.ts` doit être suivie d’un nouveau `npm run balance`.
- Côté interface (PR #52, QASSI), l’écran de campagne affiche les cinq badges nominaux en
  distinguant les obtenus et ceux qui manquent (`SidePanel.tsx`, `NOMINAL_TITLE_IDS` /
  `TITLE_LABELS`, styles `.title-badge`, e2e `campaign.spec.ts`) ; `journee_noire` reste exclue
  des badges collectionnables.
