# ADR-0004 — PRNG seedé à flux nommés

- **Statut** : accepté
- **Date** : 2026-12-15
- **Décideurs** : QASSI, HACHIM

## Contexte

L'ADR-0003 impose un domaine déterministe : même graine + même séquence d'`Action` ⇒ même état final.
Il faut donc un générateur d'aléas **seedé, injectable et sérialisable**, sans `Math.random()`.

Le simulateur comporte plusieurs sources d'aléa qui ne doivent pas se parasiter : arrivées de patients,
choix des motifs, erreurs de consultation, événements de la journée. Avec un flux unique, ajouter un tirage
dans une fonction décale rétroactivement tous les systèmes suivants : l'équilibrage devient incompréhensible
et les sauvegardes cessent de se rejouer.

## Décision

1. **Algorithme** : `mulberry32` (32 bits), rapide, pur, sans état global, largement éprouvé.
2. **Dérivation** : chaque flux est nommé (`arrivals`, `quality`, `events`, …). Sa graine initiale est
   `mix32(graine, FNV1a(étiquette))`, si bien que deux flux frères sont indépendants.
3. **`fork(étiquette)`** dérive un flux depuis la graine d'origine, **pas** depuis l'état courant :
   l'ordre ou le nombre de tirages du parent n'influence pas les enfants.
4. **Sérialisation** : `save()` renvoie `{ seed, label, state, draws }` et `restoreRandom()` reconstruit
   le flux à l'identique. C'est ce que `localStorage` persistera avec l'état de la partie.
5. **Contrat d'API** : `nextUnit()` dans `[0, 1)`, `nextInt(min, max)` bornes **incluses**,
   `chance(p)` pour un tirage de Bernoulli, `pick(liste)` pour un choix uniforme.

## Conséquences

**Positives**

- Les systèmes peuvent évoluer indépendamment : un tirage ajouté dans `quality` ne change pas les arrivées.
- Une partie sauvegardée reprend exactement, sans rejouer les ticks précédents.
- Les tests peuvent verrouiller une séquence de référence et détecter toute rupture de compatibilité.

**Négatives / coûts**

- Il faut choisir une étiquette par système et la conserver dans le temps ; renommer un flux change ses aléas.
- La qualité statistique de `mulberry32` est suffisante pour un jeu, pas pour de la cryptographie
  (ce dont le projet n'a aucun besoin).

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| `Math.random()` | non reproductible, interdit par l'ADR-0003 |
| `crypto.getRandomValues()` | non déterministe, dépend du navigateur |
| Un seul flux séquentiel | couplage caché entre systèmes, équilibrage et sauvegardes fragiles |
| Hash sans état `h(graine, compteur)` (mock M1) | pratique mais impose de transporter un compteur partout ; le flux nommé est plus simple à l'usage |
| PRNG cryptographique (ChaCha20) | surdimensionné, coût et complexité inutiles pour un jeu de gestion |
