# PRD — Clinique sous pression

**Version** : 0.1 (M0) · **Statut** : validé pour implémentation · **Dernière mise à jour** : 1 décembre 2026

---

## 1. Objet

Spécifier **Clinique sous pression**, jeu sérieux de simulation et de gestion d'une maison de santé
pluriprofessionnelle française, en 2D vue de dessus.

Ce document décrit **les règles du jeu, les interactions, le système de score et les événements**.
Le modèle de domaine détaillé (entités, processus, contraintes) est dans [`domain-model.md`](domain-model.md).

### 1.1 Objectif produit

Proposer une représentation fidèle du fonctionnement d'une maison de santé : ses acteurs, ses processus,
ses contraintes et ses mécanismes de gestion, sous forme d'un jeu interactif et noté.

### 1.2 Objectif pédagogique

Faire **éprouver** par le joueur que, dans les soins primaires, cinq objectifs sont en tension permanente :

1. garantir l'**accès** aux soins,
2. préserver la **qualité clinique**,
3. assurer la **satisfaction** des patients,
4. maintenir la **viabilité économique**,
5. protéger le **bien-être de l'équipe**.

Il n'existe pas de stratégie qui maximise les cinq simultanément. Le jeu doit rendre cette arbitrage
**visible, ressenti et discutable** — pas seulement affiché sous forme de tableau de bord.

### 1.3 Ce que le jeu n'est pas

Le jeu **ne pose aucun diagnostic**, ne prescrit rien et ne simule aucune décision médicale.
Il modélise des **parcours organisationnels**. Le « patient mystère » teste le bon **circuit administratif
et logistique**, jamais la bonne pathologie.

Cette limite est volontaire : elle évite tout contenu assimilable à un avis médical et recentre le jeu sur
son véritable objet — l'organisation.

---

## 2. Public cible

| Profil | Usage |
|---|---|
| Étudiant en ingénierie / gestion | découvrir les arbitrages d'une organisation de soins |
| Enseignant | support de TD, discussion des compromis |
| Curieux | partie courte (10–15 min par journée) |

Aucune connaissance médicale n'est requise. Aucune compétence de gestion n'est requise pour commencer :
le tutoriel de la journée 1 introduit les leviers un par un.

---

## 3. Boucle de jeu

```
Briefing du matin  →  Journée simulée  →  Fin de journée  →  Briefing du lendemain
   (planifier)         (arbitrer)         (score + titre)      (hériter de l'état)
```

- **1 partie = 1 journée** de 8 h simulées. 1 tick = 1 minute simulée. Vitesse : pause / ×1 / ×2 / ×4.
- **1 campagne = 5 journées** (lundi → vendredi).
- Entre deux journées, l'état se transmet : **trésorerie, fatigue accumulée, équipement cassé, réputation**.
- La journée peut être **rejouée librement**, mais **seule la première réussite compte** pour la campagne.

### 3.1 Progression narrative

| Jour | Rôle | Événements |
|---|---|---|
| J1 | Tutoriel progressif | *médecin en retard* (unique) |
| J2 | Première crise | *vague de grippe* |
| J3 | Contraintes matérielles | *panne ECG* + *contrôle surprise* |
| J4 | Combinaisons | 2 événements tirés au sort |
| J5 | Journée noire | 3 événements, dont une combinaison handicapante |

Au-delà du jour 5, un mode libre permet de rejouer n'importe quelle journée avec une graine choisie.

---

## 4. Contrôles

> **Version livrée.** La colonne « Version livrée » compare l'intention initiale aux contrôles
> réellement exposés par `src/ui/`. La mention « non retenu dans la version livrée » signale une
> action absente de l'interface ; le cas échéant, le levier peut subsister dans le moteur.

| Action | Souris / clavier | Version livrée |
|---|---|---|
| Sélectionner un patient | clic sur son sprite | clic sur le plan ou dans la file d'attente |
| Affecter un patient à un professionnel | glisser-déposer patient → professionnel | non retenu dans la version livrée : sélection du patient puis bouton « Affecter à » (nom du professionnel) |
| Changer la priorité dans la file | glisser-déposer dans la file d'attente | non retenu dans la version livrée : sélection du patient puis boutons P1 à P5 |
| Ouvrir / fermer une salle | clic sur la salle puis bouton | non retenu dans la version livrée |
| Réparer un équipement | clic sur l'équipement puis « Réparer » | bouton « Réparer » dans la carte Équipements |
| Appeler un remplaçant | bouton « Renfort » (coût immédiat) | non retenu dans la version livrée (levier moteur `callBackup`, utilisé par la stratégie d'équilibrage « Prudente ») |
| Reporter un patient | clic droit sur le patient → « Reporter » | sélection du patient puis bouton « Reporter le patient » |
| Pause / reprendre | `Espace` | `Espace` ou bouton |
| Vitesse | `1` `2` `4` | touches `1`, `2`, `4` ou boutons ×1, ×2, ×4 |
| Terminer la journée | bouton « Fermer le cabinet » | bouton « Fermer la journée » |

Toutes les actions sont **réversibles ou explicitement coûteuses** ; aucune n'est définitive sans
confirmation (sauf la fermeture du cabinet).

---

## 5. Actions du joueur et coûts

| Action | Effet immédiat | Coût différé | Version livrée |
|---|---|---|---|
| Prioriser un patient | réduit son attente | allonge celle des autres | oui (boutons P1 à P5) |
| Ajouter des créneaux | + patients traités | − satisfaction, − qualité (consultations écourtées) | non retenu dans la version livrée |
| Garder des créneaux tampons | absorbe un imprévu | − patients traités | non retenu dans la version livrée |
| Affecter un professionnel à une salle | débloque des consultations | surcharge locale → fatigue | non retenu dans la version livrée (l'affectation lie le patient au professionnel) |
| Ouvrir une salle | + capacité | + charges, + personnel requis | non retenu dans la version livrée |
| Réparer un équipement | rétablit les examens | coût + indisponibilité pendant la réparation | oui (bouton « Réparer », 200 €) |
| Appeler un renfort | + capacité immédiate | coût salarial, endettement | non retenu dans la version livrée (levier moteur `callBackup`) |
| Reporter un patient | désengorge la file | − accès, − réputation | oui (bouton « Reporter le patient ») |
| Fermer le cabinet | termine la journée | les patients restants partent sans consultation | oui (bouton « Fermer la journée ») |

---

## 6. Système de score

### 6.1 Les cinq piliers

Chaque pilier est noté de **0 à 100**.

| Pilier | Poids | Indicateurs sources |
|---|---|---|
| **Accès** | 20 % | délai avant le prochain rendez-vous, temps d'attente en salle, taux de patients partis sans consultation |
| **Qualité** | 25 % | taux d'erreurs évitables, taux de suivi des pathologies chroniques, consultations écourtées |
| **Satisfaction** | 20 % | attente ressentie, durée de consultation, continuité (revoir le même praticien), accueil |
| **Viabilité** | 20 % | marge de la journée, trésorerie, endettement |
| **Bien-être** | 15 % | charge de travail, heures supplémentaires, fatigue cumulée, absentéisme, démissions |

### 6.2 Normalisation

Chaque indicateur est converti en note 0–100 par **paliers explicites**, jamais par une formule opaque.
Exemple pour le temps d'attente moyen :

| Attente moyenne | Note |
|---|---|
| ≤ 10 min | 100 |
| 20 min | 75 |
| 30 min | 50 |
| 45 min | 25 |
| ≥ 60 min | 0 |

Interpolation linéaire entre les paliers. Les paliers sont définis dans une **configuration typée**
(`score.config.ts`), pas dans le code de calcul.

### 6.3 Agrégation

```
IPC_brut = 0,20·Accès + 0,25·Qualité + 0,20·Satisfaction + 0,20·Viabilité + 0,15·Bien-être

pénalité = 0,8   si un pilier < 30        (négligence)
         = 0,6   si un pilier < 15        (défaillance)
         = 1,0   sinon

IPC = IPC_brut × pénalité
```

**Justification de la pénalité** : une moyenne pondérée seule est exploitable — on peut sacrifier un pilier
pour maximiser les autres. La pénalité encode une réalité du domaine : *un cabinet ne peut pas être
« rentable » avec une équipe épuisée ou des patients maltraités*. La moyenne conserve la lisibilité,
la pénalité rétablit la tension.

### 6.4 États d'échec

La journée (ou la campagne) s'arrête immédiatement si :

| État d'échec | Seuil |
|---|---|
| Faillite | trésorerie < −5 000 € |
| Effondrement de l'équipe | 2 démissions sur la campagne |
| Scandale | taux d'erreurs > 15 % pendant 2 journées consécutives |
| Retrait d'agrément | 3 non-conformités majeures au contrôle |

Un échec n'est pas une punition : l'écran explique **quelle décision** y a conduit et propose de rejouer
la journée. C'est un outil pédagogique.

### 6.5 Pondérations par scénario

Les poids par défaut (ci-dessus) valent pour la campagne. En mode scénario, ils varient :

| Scénario | Accès | Qualité | Satisfaction | Viabilité | Bien-être |
|---|---|---|---|---|---|
| Campagne standard | 20 | 25 | 20 | 20 | 15 |
| Désert médical | 35 | 20 | 15 | 10 | 20 |
| Clinique au bord de la faillite | 10 | 20 | 15 | 40 | 15 |

Une même performance ne vaut donc pas la même chose selon le contexte — ce qui est précisément le propos.

### 6.6 Note finale de la campagne

```
Note_campagne = moyenne des IPC journaliers + bonus de progression
bonus ∈ [0 ; +5] selon l'amélioration entre la première et la dernière journée
```

Le bonus récompense l'apprentissage plutôt que la performance finale : la courbe compte autant que le niveau.

---

## 7. Événements

Chaque événement est un **modificateur d'état horodaté**. Aucun événement ne retire de points directement :
il modifie la simulation, et le score suit.

### 7.1 Catalogue

| Événement | Déclenchement | Effet simulé | Réponses possibles |
|---|---|---|---|
| **Vague de grippe** | J2, ou tirage | `arrivalRate ×2,5` pendant 3 h ; consultations respiratoires +5 min ; risque de contagion si la salle d'attente est saturée (capacité atteinte) | ouvrir une zone de débordement, trier, reporter les cas bénins, ajouter des créneaux |
| **Panne de l'ECG** | J3, ou tirage | équipement `ecg` indisponible ; les patients en protocole cardiaque sont bloqués | réparer (coût + délai), rediriger vers un confrère (coût, satisfaction), reporter |
| **Médecin en retard** | J1 (tutoriel), ou tirage | 1 praticien indisponible 90 min ; ses patients déjà arrivés attendent avec une patience qui décroît vite | redistribuer vers un autre médecin, appeler un remplaçant, rebooker |
| **Contrôle surprise** | J3, ou tirage | aucune action immédiate : l'inspecteur échantillonne les **4 heures précédentes** (attente max, pauses prises, hygiène, sécurité des locaux) | pas de réponse directe — c'est la conséquence de la discipline de la journée |
| **Patient mystère** | tirage | un parcours inhabituel (ALD + tiers payant + interprète, ou circuit multi-étapes) à router correctement | assigner le bon professionnel, la bonne salle, dans le bon ordre |

### 7.2 Combinaisons

Le moteur tire 2 à 3 événements par journée à partir d'un deck, avec des combinaisons explicitement
handicapantes :

- **vague de grippe + médecin en retard** — la pire configuration
- **panne ECG + contrôle surprise** — la conformité se paie
- **patient mystère + vague** — le parcours atypique se perd dans la file

### 7.3 Reproductibilité

Chaque partie possède une **graine affichée et rejouable**. Même graine + mêmes actions ⇒ même partie.
C'est la condition de l'équilibrage mesuré et de la reproductibilité des bugs.

---

## 8. Titres de fin de journée

Le titre récompense **la manière de gérer**, pas seulement le total.

### 8.1 Métriques dédiées

| Métrique | Définition |
|---|---|
| **Coordination** | `1 − (temps morts du personnel + conflits de salle) / temps total` |
| **Résilience** | vitesse de retour à la normale après le pic d'un événement (taille de file + satisfaction) |
| **Prudence** | marge réalisée, respect du budget d'urgence, checklist de conformité |

### 8.2 Attribution

Le titre est attribué par **écart au profil de référence du scénario**, sur le groupe de piliers concerné
(argmax). Le classement est donc relatif à la journée jouée, pas absolu.

| Titre | Condition | Message |
|---|---|---|
| **Chef d'orchestre** | meilleure Coordination | l'équipe tourne sans temps mort ni conflit |
| **As de l'imprévu** | meilleure Résilience | la crise est absorbée et la situation rétablie vite |
| **Champion des patients** | meilleurs Accès + Satisfaction | l'attente et le confort ont été préservés |
| **Gardien de l'équipe** | meilleur Bien-être | personne n'a été sacrifié |
| **Gestionnaire prudent** | meilleurs Viabilité + Prudence | la journée est rentable et conforme |
| **Journée noire** | IPC < 40 | la journée a échappé au joueur |

Les cinq titres nominaux sont **collectionnables** sur la campagne ; l'écran de campagne affiche les badges
obtenus et ceux qui manquent.

---

## 9. Retour au joueur

### 9.1 Pendant la journée

- barre de temps et horloge
- file d'attente visible, avec patience de chaque patient
- indicateurs en direct : attente moyenne, patients traités, trésorerie, fatigue de l'équipe
- bandeau d'événement actif (durée restante)

### 9.2 Fin de journée

1. **Le titre**, en grand, avec une phrase
2. **Radar des cinq piliers**
3. **Trois chiffres marquants** (ex. « 47 min d'attente moyenne », « 2 départs évités »)
4. **Une fiche de 3 lignes** reliant la journée à une notion réelle
   (ex. *le renoncement aux soins*, *la fatigue comme cause d'erreur*)

La fiche est ce qui distingue un jeu d'un jeu sérieux : elle explicite l'apprentissage au lieu de le laisser
implicite.

---

## 10. Hors périmètre (v1)

- diagnostic, prescription, posologie, imagerie médicale réaliste
- données de santé réelles ou nominatives
- multijoueur, réseau, comptes utilisateurs
- backend, base de données
- 3D, moteur de jeu externe
- édition de scénarios par le joueur (envisagé v2)

---

## 11. Critères de succès

### 11.1 MVP (fin M2)

- [x] une journée complète jouable de bout en bout
- [x] patients qui arrivent, font la queue, consultent, partent
- [ ] affectation manuelle par glisser-déposer — non retenu dans la version livrée (affectation manuelle conservée : sélection du patient puis bouton « Affecter à »)
- [x] IPC calculé et affiché
- [x] un événement fonctionnel (médecin en retard)

### 11.2 Version finale (fin M4)

- [x] campagne de 5 journées avec transmission d'état
- [x] les 5 événements et leurs combinaisons
- [x] les 5 titres + titre d'échec
- [x] pénalités et états d'échec effectifs
- [x] test d'équilibrage : aucune stratégie ne domine, la stratégie passive est clairement perdante
- [x] dockerisation et démarrage en une commande
- [x] rapport PDF (2–3 pages) et vidéo de démonstration (90–120 s)

### 11.3 Critère de qualité du score

Une stratégie unique ne doit pas permettre d'atteindre le meilleur IPC sur toutes les journées.
Si c'est le cas, la pondération ou les paliers sont à revoir — et la correction doit être consignée
dans un ADR.

---

## 12. Glossaire

| Terme | Définition |
|---|---|
| **IPC** | Indice de Performance du Cabinet, note 0–100 |
| **Pilier** | l'une des cinq dimensions du score |
| **Tick** | unité de temps simulée, 1 tick = 1 minute |
| **Journée** | 8 h simulées, de l'ouverture à la fermeture |
| **Campagne** | 5 journées liées |
| **Parcours** | enchaînement accueil → attente → consultation → examen → facturation |
| **Graine** | nombre qui fixe le hasard ; même graine = même partie |
| **Résilience** | capacité à revenir à la normale après un pic |
| **Référence de scénario** | profil de performance attendu, servant de base au calcul des titres |
