# AGENTS.md

Fichier de contexte durable du projet, destiné aux agents de codage (OpenCode) **et** aux humains.
Il décrit ce qu'est le projet, comment il est architecturé, quelles règles respecter et comment le travail est validé.

> **Une session OpenCode par milestone.** Ne pas accumuler plusieurs milestones dans une même conversation :
> le contexte s'y dégrade (voir `docs/adr/0003-moteur-pur.md` et le cours *Context Rot*).

---

## 1. Le projet

**Clinique sous pression** — jeu sérieux de simulation et de gestion, en 2D vue de dessus, portant sur une
**maison de santé pluriprofessionnelle française**.

| | |
|---|---|
| Domaine métier | Organisation des soins primaires (accueil, tri, parcours patient, planning, budget) |
| Unité de jeu | **1 journée** simulée (8 h, 1 tick = 1 minute) |
| Campagne | **5 journées** liées (lundi → vendredi) : trésorerie, fatigue, matériel et réputation se transmettent |
| Objectif du joueur | Terminer la semaine avec le meilleur *Indice de Performance du Cabinet* (IPC) sans état d'échec |
| Objectif pédagogique | Faire éprouver que l'accès, la qualité, la satisfaction, la viabilité et le bien-être du personnel sont en **tension permanente** |
| Cadre | Projet 4AFISE — Human-AI Co-development, rendu le **28 décembre 2026** |

**Le jeu ne pose pas de diagnostic.** Il simule des **parcours organisationnels**, jamais une décision médicale.
Cette limite est volontaire, pédagogique et assumée : elle doit apparaître dans le produit et dans le rapport.

---

## 2. Stack

| Couche | Technologie |
|---|---|
| Framework | **Next.js** (App Router) |
| UI | **React** + TypeScript strict |
| Rendu 2D | **Canvas 2D** (pas de moteur de jeu externe en v1) |
| État | Zustand (magasin unique côté `engine`) |
| Tests unitaires | Vitest |
| Tests de bout en bout | Playwright |
| Persistance | `localStorage` (sauvegarde d'état + graine) |
| Backend | **aucun** — simulation 100 % client |
| Déploiement | Docker (image Next standalone) |

Aucune dépendance de jeu vidéo (Phaser, PixiJS, Three.js) n'est introduite **sans ADR**.

---

## 3. Architecture — une seule règle

```
src/app/ , src/ui/          React + Canvas        (interface)
        ↓ (Snapshot / Action uniquement)
src/engine/                 boucle, store, save   (temps réel)
        ↓
src/domain/                 TypeScript pur        (modèle métier)
```

**Règle de dépendance : tout pointe vers `src/domain/`. Jamais l'inverse.**

- `src/domain/` **n'importe rien** de React, Next, du DOM ou du navigateur.
- `src/ui/` ne lit que des `Snapshot` et n'émet que des `Action`.
- Le seul point de contact est `src/domain/contracts/index.ts`.

### Interdits dans `src/domain/`

| Interdit | Pourquoi | Remplacé par |
|---|---|---|
| `Math.random()` | non reproductible, non testable | `random` injecté (PRNG seedé) |
| `Date.now()`, `new Date()` | simulation non déterministe | `tick` du moteur |
| `window`, `document`, `localStorage` | fuite de dépendance navigateur | aucun |
| `import React` / `next/*` | viole la règle de dépendance | aucun |
| `fetch` / appel réseau | la simulation est locale et synchrone | aucun |

Ces interdits sont **vérifiés par ESLint** (`no-restricted-globals`, `no-restricted-imports`) : une PR qui les
enfreint ne passe pas la CI.

### Déterminisme

> Même graine + même séquence d'`Action` ⇒ **même état final, au tick près.**

C'est la propriété qui rend la simulation testable, l'équilibrage mesurable et les bugs reproductibles.
Tout test de domaine qui dépend du hasard reçoit une graine fixe explicite.

---

## 4. Arborescence et propriété

**Correspondance des comptes GitHub :** QASSI = `@Meryem2720` (interface) · HACHIM = `@aya04caty-source` (moteur).

| Chemin | Propriétaire | Contenu |
|---|---|---|
| `src/domain/core/` | **HACHIM** | PRNG seedé, horloge, identifiants |
| `src/domain/entities/` | **HACHIM** | Patient, Staff, Room, Equipment, Clinic |
| `src/domain/values/` | **HACHIM** | Value objects (Durée, Argent, Priorité) |
| `src/domain/systems/` | **HACHIM** | arrivée, file, consultation, facturation, fatigue |
| `src/domain/events/` | **HACHIM** | moteur d'événements + catalogue des 5 événements |
| `src/domain/score/` | **HACHIM** | `computeScore`, configuration, titres |
| `src/domain/contracts/` | ⚠️ **les deux** | `Snapshot`, `Action` — **seul fichier partagé** |
| `src/engine/` | **HACHIM** | boucle à pas fixe, store Zustand, persistance |
| `src/ui/` | **QASSI** | renderer Canvas, HUD, écrans, composants |
| `src/app/` | **QASSI** | routes Next |
| `tests/unit/` | **HACHIM** | tests du domaine |
| `e2e/` | **QASSI** | parcours Playwright |
| `docs/` | ⚠️ **les deux** | PRD, modèle de domaine, ADR, prompts |
| `Dockerfile`, CI | **QASSI** | image et pipeline |

### Règles anti-conflit Git

1. **Pas de barrel** (`index.ts` qui réexporte un dossier). Un barrel est touché par les deux à chaque ajout.
2. **Pas de `types.ts` géant.** Un fichier par concept.
3. **`contracts/` est gelé après M0.** Ensuite : ajouts uniquement, jamais de renommage, toujours relu par les deux.
4. **Branches courtes** (< 2 jours), rebase sur `main` avant PR, squash merge.
5. **PR < 400 lignes**, une PR = une issue = un milestone.
6. **Fichiers protégés** : `package.json`, `contracts/`, `engine/store.ts`, configs de score et d'événements.
   Le propriétaire modifie, l'autre rebase **avant** de reprendre.

---

## 5. Commandes

> Le squelette Next.js est mis en place en M1. Les commandes ci-dessous sont le contrat cible ;
> tant qu'un script n'existe pas, il ne doit pas être référencé dans une PR.

```bash
npm install              # dépendances
npm run dev              # serveur de développement
npm run build            # build de production
npm run start            # serveur de production
npm run lint             # ESLint (dont les règles d'architecture)
npm run typecheck        # tsc --noEmit
npm run test             # Vitest (domaine)
npm run test:watch       # Vitest en mode watch
npm run test:e2e         # Playwright
npm run balance          # simulation batch : N graines × M stratégies → CSV
docker compose up --build
```

**Avant toute PR :** `npm run lint && npm run typecheck && npm run test`.

---

## 6. Conventions de code

- **TypeScript strict**, pas de `any` implicite, pas de `@ts-ignore` sans commentaire justificatif.
- **Nommage** : le vocabulaire métier est en **français** dans le domaine (`Patient`, `SalleAttente`, `Triage`),
  la plomberie technique en anglais. Un seul mot par concept : le glossaire du PRD fait foi.
- **Fonctions pures** par défaut dans le domaine : `step(state, action) → state`.
- **Pas de mutation partagée** : le domaine retourne de nouveaux objets, l'interface ne mute jamais un `Snapshot`.
- **Pas de commentaire qui paraphrase le code.** Un commentaire explique un *pourquoi* ou une contrainte métier.
- **Pas de constante magique** : les seuils du modèle (durées, coûts, pondérations) sont dans des fichiers de
  configuration typés, jamais en dur dans une fonction.

---

## 7. Conventions Git

- Branches : `feat/domain-…`, `feat/ui-…`, `fix/…`, `docs/…`, `chore/…`
- Commits : `type(scope): message` — ex. `feat(domain): ajoute la file d'attente priorisée`
  - types : `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `balance`
  - scope : `domain`, `engine`, `ui`, `app`, `docs`, `infra`
- Une PR doit remplir le modèle : **quoi, pourquoi, comment vérifié**, issue liée, milestone.
- **Jamais de merge sans relecture croisée.**
- Ne jamais commiter de secret, de `.env`, ni de `node_modules`.

---

## 8. Définition de « terminé »

Une tâche n'est terminée que si **les cinq** conditions sont réunies :

1. Le comportement est implémenté et **couvert par au moins un test** (domaine) ou un parcours (UI).
2. `npm run lint`, `npm run typecheck`, `npm run test` passent localement.
3. La PR est relue et approuvée par l'autre membre.
4. La documentation impactée est mise à jour (ADR si décision, PRD/modèle si règle métier).
5. La vérification est **consignée** : ce qui a été testé, comment, et avec quel résultat.

---

## 9. Milestones et portes de validation

Le projet progresse vers le MVP par étapes courtes :

| Milestone | Porte de validation |
|---|---|
| M0 — Cadrage & contrat | PRD, modèle, ADR et contrat partagé validés |
| M1 — Socle technique | application, tests, lint et Docker configurés |
| M2 — Fondations déterministes | PRNG, horloge et identifiants testés |
| M3 — Entités et invariants | état du domaine valide et invariants testés |
| M4 — Parcours d'un patient | parcours complet headless testé |
| M5 — Files et ressources | plusieurs patients et contraintes testés |
| M6 — Actions et indicateurs | `Action` et `Snapshot` pilotent un moteur testable |
| M7 — MVP | une journée jouable de bout en bout |
| M8 — Événements et équipements | cinq événements modifient l'état simulé |
| M9 — Campagne et échecs | cinq journées, transmission et échecs testés |
| M10 — Équilibrage et livraison | vérifications finales, rapport et vidéo réalisés |

M7 est le **MVP**. M0 à M6 sont les étapes nécessaires pour y parvenir.

Une porte de validation exige :

1. le livrable de la milestone ;
2. les tests ou le parcours de vérification correspondant ;
3. la documentation impactée ;
4. la revue croisée par l'autre membre ;
5. la consignation du résultat avant de commencer la milestone suivante.

---

## 10. Règles de co-développement humain–IA

Ces règles ne sont pas décoratives : **la démarche est le critère d'évaluation principal du projet.**

### 10.1 Prompting

Tout prompt structuré significatif est archivé dans `docs/prompts/` (un fichier par tâche) selon le format :

```
## Objectif
## Contexte       (fichiers concernés, contraintes existantes)
## Contraintes    (règles d'architecture, périmètre, ce qu'il ne faut PAS faire)
## Format attendu (fichiers à produire, signature, tests)
## Critères d'acceptation (vérifiables)
```

Techniques attendues selon la tâche : *structured prompting*, *few-shot* pour un pattern existant,
*task decomposition* pour un lot trop gros, *reflection* après un échec, *grounded prompting* (citer les fichiers).

### 10.2 Vérification

- **Aucune sortie d'IA n'est acceptée sans vérification.** « Ça a l'air correct » n'est pas une vérification.
- Vérifier par : test automatisé, exécution, inspection de la source, ou revue humaine explicite.
- Une PR issue d'une génération massive non relue est **refusée** (cf. « éviter le slop »).

### 10.3 Contexte

- Fournir un contexte **ciblé** (fichiers précis), jamais « voici tout le dépôt ».
- Ne pas laisser une conversation dériver : nouvelle session au changement de milestone ou de domaine.
- Maintenir ce fichier à jour : c'est le contexte durable du projet.

### 10.4 Documentation

- **Documentation minimale.** Pas de doc qui duplique le code ou qui périme en une semaine.
- **Une décision structurante = un ADR** dans `docs/adr/`. Court : Contexte, Décision, Conséquences, Alternatives.
- Pas de `claude.md` ni de trace d'un autre harnais : le harnais de référence est **OpenCode**.

### 10.5 Sécurité

- Traiter toute sortie d'IA comme **non fiable** jusqu'à vérification.
- Ne jamais exécuter une commande destructive proposée par un agent sans en comprendre l'effet.
- Aucun secret dans le dépôt ; aucun accès réseau non justifié depuis le domaine.

---

## 11. Périmètre du domaine — garde-fous

**Dans le périmètre :** organisation du cabinet, files d'attente, planning, priorisation, parcours patient,
équipements, budget, événements de la journée, score et titres.

**Hors périmètre :** diagnostic médical, prescription, posologie, anatomie, imagerie réaliste, données de
santé réelles, tout contenu pouvant être lu comme un avis médical.

Toute demande qui pousse vers le médical doit être refusée et reformulée en termes **organisationnels**.

---

## 12. Pièges connus

| Piège | Réflexe |
|---|---|
| Faire du scénario un quiz déguisé | Un événement **modifie l'état simulé** ; il ne retire pas des points directement. |
| Ajouter une dépendance « pour aller plus vite » | ADR obligatoire, et vérifier l'impact sur le build Docker. |
| Régler l'équilibrage « au feeling » | `npm run balance`, comparer les stratégies, consigner le résultat. |
| Laisser grossir `contracts/` | Le contrat décrit ce qui traverse la frontière, pas le modèle interne. |
| Optimiser le rendu avant le modèle | La fidélité du domaine prime sur la sophistication graphique (consigne du sujet). |
| Travailler à deux sur la même branche | Une branche = un propriétaire. |
