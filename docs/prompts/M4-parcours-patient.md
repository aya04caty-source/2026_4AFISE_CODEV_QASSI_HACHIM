# Prompt — M4 · Parcours d'un patient

> Prompt structuré de la session du 20 décembre 2026, archivé conformément à `AGENTS.md` §10.1.

## Objectif

Livrer M4 en deux lots : le **système d'arrivée des patients** (P1, issue #4) puis le **cycle de
consultation et la probabilité d'erreur** (P5, issue #6), avec un parcours complet headless testé.

## Contexte

Fichiers fournis et cités :

- `docs/domain-model.md` §5, §5.1 — processus P1 et P5, durées de référence
- `docs/prd.md` §6.1, §7.3 — taux d'erreur, reproductibilité
- `docs/adr/0003-moteur-pur.md` et `docs/adr/0004-prng-flux.md` — déterminisme, flux nommés `arrivals` / `quality`
- `src/domain/contracts/index.ts` — `PatientMotive`, `Priority`, `EquipmentKind`, `Minutes`, `Tick`
- `src/domain/core/random.ts`, `clock.ts`, `ids.ts`, `errors.ts` — fondations M2
- `src/domain/entities/patient.ts`, `staff.ts`, `room.ts`, `day-counters.ts` — entités M3
- `AGENTS.md` §3, §6, §8 — pureté du domaine, conventions, définition de « terminé »

Branches : `feat/domain-arrivals` puis `feat/domain-consultation`, depuis `develop` (`b902e87`).

## Contraintes

- Code uniquement dans `src/domain/systems/` ; tests dans `tests/unit/systems/`.
- Aucune dépendance React, Next, DOM, `Math.random()`, `Date.now()`, réseau.
- TypeScript strict, fonctions pures, aucune mutation partagée.
- Aucune constante métier en dur : taux, durées, pondérations et coefficients dans des fichiers
  de configuration typés (`arrivals.config.ts`, `consultation.config.ts`).
- Pas de barrel, un fichier par concept. Aucune modification de `contracts/`.

## Format attendu

| Fichier | Rôle |
|---|---|
| `src/domain/systems/arrivals.config.ts` | `ArrivalConfig`, `ARRIVAL_CONFIG` |
| `src/domain/systems/arrivals.ts` | `hourlyArrivalRate`, `reputationFactor`, `arrivalProbability`, `drawPatientProfile`, `generateArrival` |
| `src/domain/systems/consultation.config.ts` | `ConsultationConfig`, `CONSULTATION_CONFIG` |
| `src/domain/systems/consultation.ts` | `consultationDuration`, `consultationErrorProbability`, `startConsultation`, `finishConsultation`, `isConsultationDue` |
| `tests/unit/systems/arrivals.test.ts` | 17 tests |
| `tests/unit/systems/consultation.test.ts` | 18 tests |
| `tests/unit/systems/parcours.test.ts` | 4 tests (parcours complet headless) |
| `docs/domain-model.md` §5.2 | configuration P1/P5 consignée |

## Critères d'acceptation

- [x] Issue #4 : nombre d'arrivées cohérent avec le profil horaire (pic 8 h–10 h).
- [x] Issue #4 : tirage motif / âge / priorité via le PRNG seedé, reproductible à graine égale.
- [x] Issue #4 : modulation par la réputation (0 → ×0,5, 50 → ×1, 100 → ×1,5).
- [x] Issue #4 : sur 8 h simulées, aucun patient généré en dehors des heures d'ouverture.
- [x] Issue #6 : durée = base(motif) × facteur(vitesse) × facteur(fatigue), durées de base en config.
- [x] Issue #6 : probabilité d'erreur = f(compétence, fatigue, durée écourtée).
- [x] Issue #6 : un professionnel fatigué (≥ 80) produit significativement plus d'erreurs.
- [x] Issue #6 : une consultation écourtée dégrade la qualité (risque ×2, erreurs statistiquement plus nombreuses).
- [x] Issue #6 : salle et professionnel libérés à la fin, patient en `billing`.
- [x] Parcours complet headless : arrivées seedées → accueil → attente → consultation → facturation → départ.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` passent.

## Vérification consignée

| Commande | Résultat |
|---|---|
| `npm run lint` | 0 erreur |
| `npm run typecheck` | 0 erreur |
| `npm run test` | **141/141** tests verts, dont 39 nouveaux (arrivées 17, consultation 18, parcours 4) |
| `npm run build` | build de production OK |

Scénario headless (`tests/unit/systems/parcours.test.ts`) : une journée simulée complète avec
réputation 50 et graine `20261220` — arrivées uniquement dans `[0, 480)`, consultations et abandons
comptés, tous les patients terminent en `left`, ressources libérées, empreinte identique à graine
égale et différente avec une autre graine.
