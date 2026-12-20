# Prompt — M3 · Entités et invariants

> Prompt structuré de la session du 19–20 décembre 2026, archivé conformément à `AGENTS.md` §10.1.

## Objectif

Modéliser les entités internes du domaine (`Patient`, `Staff`, `Room`, `Equipment`) avec leurs machines à
états et leurs invariants, sans aucune dépendance à l'interface.

## Contexte

Fichiers fournis et cités :

- `docs/domain-model.md` §3.1–3.4 — attributs, machine à états et invariants des entités
- `docs/domain-model.md` §5.1 — durées de référence (pour les motifs)
- `src/domain/contracts/index.ts` — `PatientPhase`, `Priority`, `StaffRole`, `RoomKind`, `EquipmentKind`
- `src/domain/core/errors.ts` — à créer : erreurs de domaine
- `src/domain/core/ids.ts` — identifiants déterministes déjà livrés (M2)
- `AGENTS.md` §3, §6, §8 — pureté du domaine, conventions, définition de « terminé »

Branche : `feat/domain-engine`, à jour depuis `develop` (`c2e0e87`).

## Contraintes

- `src/domain/entities/` uniquement pour le code ; tests dans `tests/unit/entities/`.
- Aucune dépendance React, Next, DOM, `Math.random()`, `Date.now()`, réseau.
- TypeScript strict ; fonctions pures ; jamais de mutation d'une entité d'entrée.
- Pas de barrel, un fichier par concept, pas de `types.ts` géant.
- Découpage en deux PR (< 400 lignes chacune) : patient + compteurs, puis staff/salle/équipement.

## Format attendu

| Fichier | Rôle |
|---|---|
| `src/domain/core/errors.ts` | `DomainError`, `InvariantError`, `IllegalTransitionError` |
| `src/domain/entities/patient.ts` | `Patient`, `createPatient`, `transitionPatient`, `waitPatient`, invariants |
| `src/domain/entities/day-counters.ts` | arrivées, consultations, abandons, attente cumulée |
| `src/domain/entities/staff.ts` | `Staff`, exclusivité, disponibilité, fatigue |
| `src/domain/entities/room.ts` | `Room`, capacité, admission, saturation, fermeture |
| `src/domain/entities/equipment.ts` | `Equipment`, panne, remise en service planifiée |
| `tests/unit/entities/*.test.ts` | un fichier de tests par entité |

## Critères d'acceptation

- [x] Machine à états du patient : `arriving → reception → waiting → consulting → [exam] → billing → leaving → left`.
- [x] Transitions illégales rejetées par `IllegalTransitionError` et testées.
- [x] `patience = 0` ⇒ passage en `left`, `abandoned = true`, compteur d'abandons incrémenté.
- [x] Un professionnel = un patient : second patient refusé, disponibilité verrouillée avec patient en cours.
- [x] Un cabinet = un patient : capacité 1 hors salle d'attente, fermeture refusée si occupée.
- [x] Équipement indisponible : le patient reste en attente, sa patience décroît, abandon compté.
- [x] Aucune dépendance à l'interface ; aucune mutation partagée.
- [x] `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` passent.

## Vérification consignée

| Commande | Résultat |
|---|---|
| `npm run typecheck` | 0 erreur |
| `npm run lint` | 0 erreur |
| `npm run test` | 98/98 tests verts, dont 57 pour les entités |
| `npm run build` | build de production OK |

Détail des tests : patient 15, compteurs 6, staff 17, salle 15, équipement 11 (dont scénario patient bloqué).
