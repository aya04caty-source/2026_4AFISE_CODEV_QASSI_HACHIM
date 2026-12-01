# ADR-0003 — Moteur de domaine pur, déterministe et sans dépendance navigateur

- **Statut** : accepté
- **Date** : 2026-12-01
- **Décideurs** : QASSI, HACHIM

## Contexte

Le projet est développé **à deux, en parallèle**, sur un modèle de simulation dont dépendent le score,
l'équilibrage, l'interface et les tests. Trois exigences entrent en tension :

1. **Équilibrage** : il faut pouvoir rejouer des milliers de journées pour vérifier qu'aucune stratégie
   ne domine (cf. PRD §11.3). Cela suppose une simulation exécutable **sans navigateur**.
2. **Parallélisme** : deux personnes modifient le dépôt en même temps. Il faut réduire les points de contact.
3. **Traçabilité** : une erreur constatée en jeu doit être reproductible à l'identique.

Une simulation qui lit `Math.random()` ou `Date.now()`, ou qui dépend de React, ne satisfait aucune des trois.

## Décision

`src/domain/` est un **module TypeScript pur**, avec les propriétés suivantes :

| Règle | Mise en œuvre |
|---|---|
| Aucune dépendance UI | interdiction d'importer React, Next, le DOM |
| Aucun accès au hasard global | PRNG **seedé** injecté (`mulberry32` ou équivalent) |
| Aucun accès à l'horloge système | le temps est **toujours** le `tick` courant |
| Pas de mutation partagée | `step(état, deltaTicks) → nouvel état` |
| Ordre déterministe | itérations sur collections ordonnées, jamais sur `Map`/`Set` non triés |
| Argent en entiers | centimes, jamais de flottant |

Le domaine expose **un seul point d'entrée** vers l'extérieur : `src/domain/contracts/index.ts`
(`Snapshot` en lecture, `Action` en écriture).

Les interdits sont **vérifiés par ESLint** dans la CI (`no-restricted-globals`, `no-restricted-imports`).
Un contournement nécessite un commentaire justificatif et une revue croisée.

### Test de référence

> Même graine + même séquence d'`Action` ⇒ état final **strictement identique**, sur 1 000 ticks,
> sur toute machine.

Ce test est exécuté en CI. Il est la garantie contractuelle du déterminisme.

## Justification

1. **Le domaine devient testable en headless**, donc le simulateur batch d'équilibrage (M3) est possible :
   on exécute N graines × M stratégies sans navigateur et on compare les IPC.
2. **Le déterminisme rend les bugs reproductibles** : un rapport de joueur (« à 10 h 30 l'attente explose »)
   se rejoue à l'identique avec la graine.
3. **La frontière nette réduit les conflits Git** : HACHIM possède `src/domain/`, QASSI possède `src/ui/`,
   et le seul fichier partagé est `contracts/`.
4. **C'est une exigence du cours** : architecture propre, dépendances orientées vers le cœur métier,
   modules profonds (interface étroite, comportement riche).

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| Simulation dans les composants React | intestable en headless, couplage fort, équilibrage impossible |
| Moteur de jeu externe (Phaser) | impose son cycle de vie et son état ; rend le domaine dépendant du rendu |
| Aléa global `Math.random()` | non reproductible ; rend les tests instables et les bugs irreproductibles |
| Horloge réelle (`requestAnimationFrame` + `Date.now`) | simulation dépendante de la machine ; deux joueurs ne vivent pas la même partie |
| État mutable partagé | courses, effets de bord, tests fragiles |

## Conséquences

**Positives**

- Tests rapides, déterministes, exécutables en CI sans navigateur.
- Simulateur d'équilibrage possible : la qualité du score devient **mesurable**, pas affaire d'opinion.
- Frontière claire entre les deux développeurs : moins de conflits, revues ciblées.

**Négatives / coûts**

- Le rendu doit **projeter** l'état : conversion `Snapshot → pixels` à chaque frame, avec un coût à surveiller.
- Le PRNG seedé doit être propagé partout ; oublier de l'injecter quelque part casse le déterminisme
  (d'où le test de référence en CI).
- Interdiction de certaines facilités (pas de tri par défaut, pas de `Date.now()` pour un timestamp).

**Réversibilité** : faible pour le déterminisme (il structure tout le code), élevée pour le rendu.
