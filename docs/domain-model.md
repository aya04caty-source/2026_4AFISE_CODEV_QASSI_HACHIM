# Modèle de domaine — Clinique sous pression

**Version** : 0.1 (M0) · **Périmètre** : maison de santé pluriprofessionnelle, une journée, cinq jours liés

Ce document décrit **le domaine simulé** : ses entités, ses processus, ses contraintes et ses mécanismes
de gestion. Il fait foi pour le vocabulaire utilisé dans le code (`src/domain/`) et dans le PRD.

> **Principe directeur** : la fidélité du modèle prime sur la sophistication graphique.
> Un comportement du domaine doit pouvoir être **expliqué à un professionnel de santé** et reconnu par lui
> comme plausible.

---

## 1. Contexte délimité

Le jeu modélise **l'organisation d'une maison de santé**, pas la médecine.

| Dans le contexte | Hors contexte |
|---|---|
| l'arrivée et le parcours des patients | la symptomatologie |
| l'affectation des professionnels | le diagnostic |
| la gestion des salles et équipements | la posologie, les traitements |
| le planning, la fatigue, le budget | les données de santé réelles |
| la conformité et la qualité de service | la responsabilité médicale |

Cette frontière est structurelle : **aucun objet du domaine ne représente une pathologie**. Le motif de
consultation est une **catégorie organisationnelle** (`consultation`, `suivi_chronique`, `vaccination`,
`examen`, `urgence_légère`) qui détermine une durée, une ressource et un circuit — rien de plus.

---

## 2. Langage ubiquitaire

| Terme | Sens dans le jeu | Ne pas confondre avec |
|---|---|---|
| **Patient** | usager en cours de parcours dans le cabinet | une pathologie |
| **Professionnel** | membre de l'équipe (médecin, infirmier, secrétaire, technicien) | un rôle médical prescripteur |
| **Salle** | espace physique à capacité et usage définis | un équipement |
| **Équipement** | dispositif technique partagé (ECG, écho, analyseur) | une salle |
| **File** | ensemble ordonné de patients en attente | une simple liste |
| **Parcours** | enchaînement d'étapes d'un patient | un protocole de soins |
| **Créneau** | unité de temps réservable dans l'agenda | un rendez-vous nominatif |
| **Journée** | 8 h simulées | une session de jeu réelle |
| **Événement** | perturbation horodatée de l'état | une décision du joueur |

---

## 3. Entités

### 3.1 Patient

Entité centrale, dotée d'un cycle de vie.

| Attribut | Type | Rôle |
|---|---|---|
| `id` | identifiant | unicité |
| `age` | entier | influence la durée de consultation et la priorité |
| `motif` | `PatientMotive` | détermine la durée, la ressource et le circuit |
| `priorite` | 1–5 | ordre dans la file, révisable par le joueur |
| `phase` | `PatientPhase` | position dans le parcours |
| `patience` | 0–100 | décroît en attente ; à 0, le patient part |
| `satisfaction` | 0–100 | alimentée par l'attente, la durée, l'accueil |
| `tempsAttente` | minutes | cumul d'attente, source du KPI Accès |
| `professionnelAssigne` | référence | praticien en charge |
| `salle` | référence | salle occupée |
| `equipementRequis` | référence, optionnel | pour les motifs nécessitant un examen |
| `chronique` | booléen | active le suivi obligatoire (Qualité) |

**Machine à états :**

```
arriving → reception → waiting → consulting → [exam] → billing → leaving → left
                │                                   │
                └──────────────► left ◄─────────────┘
                            (abandon ou départ)
```

**Invariants :**
- un patient en `waiting` n'a ni professionnel ni salle affectés ;
- un patient en `consulting` a **exactement** un professionnel et une salle ;
- `patience = 0` provoque une transition vers `left` et incrémente `patientsAbandonnes` ;
- un patient `left` ne peut plus être affecté.

### 3.2 Professionnel

| Attribut | Type | Rôle |
|---|---|---|
| `id` | identifiant | unicité |
| `role` | `StaffRole` | médecin généraliste, spécialiste, infirmier, secrétaire, technicien |
| `competence` | 0–100 | réduit la probabilité d'erreur |
| `vitesse` | 0–100 | réduit la durée de consultation |
| `fatigue` | 0–100 | cumulative sur la campagne ; dégrade vitesse et qualité |
| `disponible` | booléen | faux si en pause, en retard, absent |
| `finDeService` | minute | heure de fin de vacation |
| `patientEnCours` | référence | exclusivité : un professionnel, un patient |

**Contraintes :**
- un professionnel ne traite qu'**un patient à la fois** ;
- **pause légale obligatoire** : au-delà de 4 h continues, la fatigue croît plus vite et le contrôle
  surprise relève une non-conformité ;
- `fatigue ≥ 80` : probabilité d'erreur fortement augmentée et risque de départ en fin de journée.

### 3.3 Salle

| Attribut | Type | Rôle |
|---|---|---|
| `id` | identifiant | unicité |
| `type` | `RoomKind` | accueil, salle d'attente, cabinet, salle d'examen, laboratoire, caisse |
| `capacite` | entier | pour la salle d'attente : au-delà, risque de contagion et chute de satisfaction |
| `ouverte` | booléen | une salle fermée ne reçoit personne |
| `occupants` | liste | patients présents |

**Invariants :** une salle de type `cabinet` ne reçoit qu'un patient à la fois ; la salle d'attente peut
accueillir plusieurs patients mais sa **saturation** est un signal du domaine, pas un simple décor.

### 3.4 Équipement

| Attribut | Type | Rôle |
|---|---|---|
| `id` | identifiant | unicité |
| `type` | `EquipmentKind` | ECG, écho, analyseur biologique |
| `operationnel` | booléen | état de marche |
| `salleRequise` | référence | localisation |
| `dureeReparation` | minutes | indisponibilité après panne |

**Invariant :** un patient nécessitant un équipement indisponible **reste bloqué** en attente d'examen ;
il ne disparaît pas et sa patience continue de décroître.

### 3.5 Cabinet (agrégat racine)

Regroupe l'état global d'une journée :

```
Cabinet {
  jour, minute, graine
  tresorerie, marge
  reputation            // module le taux d'arrivée
  patients[], professionnels[], salles[], equipements[]
  file[]                // ordre effectif de passage
  evenementsActifs[]
  journal[]             // trace horodatée des faits marquants
}
```

`reputation` est une **boucle de rétroaction** : une bonne réputation augmente les arrivées, donc la
difficulté. Le jeu se durcit par le succès, sans réglage artificiel de difficulté.

---

## 4. Objets-valeurs

| Objet | Représentation | Règle |
|---|---|---|
| `Duree` | minutes entières ≥ 0 | jamais négative |
| `Argent` | centimes, entier | jamais de flottant (arrondi monétaire) |
| `Priorite` | 1–5 | 1 = le plus urgent |
| `Score` | 0–100 | borné, jamais hors intervalle |
| `Graine` | entier 32 bits | fixe toute la partie |
| `Tick` | entier croissant | source unique du temps |

**Aucun objet-valeur ne dépend d'une horloge système.** Le temps est **toujours** celui du tick courant.

---

## 5. Processus du domaine

| # | Processus | Entrées | Sorties | Règles structurantes |
|---|---|---|---|---|
| P1 | **Arrivée** | taux horaire, réputation, créneaux | nouveaux patients | profil d'arrivée par heure de la journée (pic 8 h–10 h) |
| P2 | **Accueil / check-in** | patient, secrétaire | patient en file | un secrétaire traite un patient à la fois ; file d'accueil si surcharge |
| P3 | **Triage** | patient, motif, âge | priorité | priorité révisable ; urgence légère passe avant un suivi non urgent |
| P4 | **File d'attente** | patients, priorités | prochain patient | ordre par priorité puis par ancienneté ; patience décroissante |
| P5 | **Consultation** | patient, professionnel, salle | patient traité | durée = base(motif) × facteur(vitesse) × facteur(fatigue) |
| P6 | **Examen** | patient, équipement | résultat | bloquant si équipement indisponible |
| P7 | **Facturation** | patient, caisse | recette | tarif par type d'acte ; tiers payant = encaissement différé |
| P8 | **Départ** | patient | libération des ressources | libère salle et professionnel, met à jour les KPI |
| P9 | **Fin de journée** | état | bilan, score, titre | les patients restants partent sans consultation (accès, réputation) |

### 5.1 Durées de référence

| Motif | Durée de base | Ressource |
|---|---|---|
| Consultation simple | 15 min | cabinet + médecin |
| Suivi chronique | 20 min | cabinet + médecin |
| Vaccination | 10 min | cabinet + infirmier |
| Examen (ECG, écho) | 15 min | salle d'examen + technicien + équipement |
| Urgence légère | 20 min | cabinet + médecin |

Ces valeurs sont **paramétrables** et vivent dans une configuration typée, pas dans le code.

### 5.2 Configuration des systèmes P1 et P5 (M4)

- **Arrivées (P1)** — `src/domain/systems/arrivals.config.ts` : taux horaires
  `[7, 6, 4, 3, 3, 3, 2, 2]` (pic 8 h–10 h), réputation 0–100 modulée linéairement de ×0,5 à ×1,5
  (neutre à 50), âge 18–90, pondérations motifs / priorités / équipements. Chaque minute ouverte,
  un tirage de Bernoulli dans le flux PRNG `arrivals` décide d'une arrivée ; hors ouverture, aucun
  patient n'est créé et aucun aléa n'est consommé.
- **Consultation (P5)** — `src/domain/systems/consultation.config.ts` : durées de base du tableau §5.1,
  facteurs de vitesse (×1 à ×0,5) et de fatigue (×1 à ×1,5), consultation **écourtée** = moitié de la
  durée (minimum 1 min). Probabilité d'erreur = `base × (1 − 0,75 × compétence) × (1 + 0,5 × fatigue)`,
  ×3 dès la fatigue ≥ 80, ×2 si écourtée, bornée à 0,9. Elle est figée au démarrage et l'erreur est
  tirée à la fin dans le flux PRNG `quality`.
- **Fin de consultation** : le patient passe en `billing` ; la salle et le professionnel sont libérés.

### 5.3 Configuration de la journée jouable (M7)

- **Boucle P1–P9** — `src/domain/systems/day.ts`, configurée par `src/domain/systems/day.config.ts` :
  équipe (2 médecins, 1 infirmier, 1 secrétaire, 1 technicien), salles (accueil, salle d'attente
  capacité 12, 2 cabinets, salle d'examen, laboratoire, caisse), équipements (ECG, écho, analyseur).
  Accueil 2 min, facturation 2 min, départ 1 min, examen 10 min.
- **Affectation** : uniquement sur décision du joueur (`assignPatient`), avec contrôle du rôle
  autorisé par motif, de la disponibilité et de l'équipement requis. La file ne se vide jamais seule.
- **Tarifs par acte** : consultation 25 €, suivi chronique 30 €, vaccination 15 €, examen 40 €,
  urgence légère 35 € (en centimes dans la configuration).
- **Événement « médecin en retard »** : au jour 1 uniquement, Dr Martin est indisponible 90 min
  à partir du démarrage ; il redevient disponible automatiquement à la fin de l'événement.
- **Fin de journée** : à 16:00 ou sur `endDay`, les patients en attente partent sans consultation
  (comptés comme abandons), les consultations en cours sont menées à terme, les ressources sont libérées.

### 5.4 Événements et équipements (M8)

- **Catalogue** — `src/domain/events/events.config.ts` : cinq définitions horodatées, calendrier
  J1–J3, combinaisons J4/J5 et réglages chiffrés (voir ADR-0007). Le tirage utilise le flux PRNG
  `events` et reste déterministe.
- **Effets simulés** : vague de grippe (`arrivalRate ×2,5`, consultations `+5 min`, satisfaction
  d'attente ×1,5, contagion si la salle d'attente est saturée — occupants = capacité) ; panne ECG (`ecg-1` non opérationnel
  240 min, examens ECG bloqués) ; médecin en retard (90 min) ; contrôle surprise (note de conformité
  sur les 4 h précédentes, delta de réputation) ; patient mystère (patient atypique injecté dans le
  parcours).
- **Réparation payante** : `repairEquipment` coûte 200 € (recalibré en M10, ADR-0009) et planifie la
  remise en service 30 min plus tard ; elle peut accélérer la remise en service automatique sans
  double paiement.
- **Projection** : `Snapshot.activeEvents` et `Snapshot.equipment` exposent les événements en cours
  et l’état des équipements (opérationnel, fin de réparation) à l’interface.

### 5.5 Campagne, échecs et rejeu (M9)

- **Configuration** — `src/domain/systems/campaign.config.ts` : 5 journées, écart de graine
  `daySeedStride`, seuils d’échec (faillite < −500 000 centimes, 2 démissions, erreurs > 15 % sur
  2 jours consécutifs, 3 non-conformités majeures), bonus de progression `[0 ; +5]` pour une
  amélioration de 20 points entre premier et dernier IPC, plafond de note 100.
- **Transmission** — `DayCarryOver` transmet trésorerie, réputation, fatigue brute par
  professionnel, professionnels démissionnaires (absents) et équipements cassés avec
  indisponibilité restante. Un professionnel de l’équipe de base dont la fatigue atteint 80 en fin
  de journée démissionne. Les renforts temporaires et l’état des salles ne sont pas transmis.
- **Échecs** — la campagne s’arrête dès une faillite (trésorerie) ou la troisième non-conformité
  majeure en cours de journée, et en fin de journée sur 2 démissions cumulées ou 2 jours
  consécutifs à plus de 15 % d’erreurs. Priorité : faillite > effondrement > scandale >
  retrait d’agrément. L’explication est portée par `CampaignFailureView`.
- **Rejeu** — `replayDay` restaure le point de départ de la journée (échec effacé). Une journée
  déjà réussie peut être rejouée librement (`CampaignView.replaying`), mais seul l’état de sa
  première réussite alimente l’historique, la note finale et `nextDay`.
- **Note finale** — moyenne des IPC des journées réussies (arrondie à 0,1) + bonus de progression
  linéaire borné `[0 ; +5]`, plafonnée à 100.
- **Sauvegarde** — `serializeCampaignState` / `deserializeCampaignState` sérialisent l’état complet
  pour le `localStorage` du navigateur (adaptateur injecté dans le moteur, restauration après
  montage React).

---

## 6. Contraintes du domaine

| Contrainte | Nature | Conséquence si violée |
|---|---|---|
| Un professionnel = un patient | physique | impossible (invariant) |
| Un cabinet = un patient | physique | impossible (invariant) |
| Pause légale après 4 h | réglementaire | non-conformité au contrôle, fatigue accélérée |
| Salle d'attente saturée | opérationnelle | contagion, chute de satisfaction |
| Équipement indisponible | matérielle | patients bloqués |
| Trésorerie négative | économique | état d'échec au-delà du seuil |
| Fatigue ≥ 80 | humaine | erreurs, démissions |
| Patients restants à la fermeture | éthique | perte d'accès, réputation |

---

## 7. Leviers du joueur (mécanismes de gestion)

Le sujet exige que l'utilisateur **influe significativement** sur la simulation. Les leviers sont :

| Levier | Portée | Effet sur le domaine |
|---|---|---|
| Prioriser la file | immédiat | réordonne P4, redistribue l'attente |
| Affecter un professionnel | immédiat | déclenche P5 |
| Ouvrir / fermer une salle | journée | change la capacité disponible |
| Ajouter / retirer des créneaux | journée | change le taux d'arrivée (P1) |
| Appeler un renfort | journée | ajoute un professionnel temporaire, coût immédiat |
| Réparer un équipement | journée | rétablit P6 après délai |
| Reporter un patient | immédiat | retire un patient de la file, coût d'accès |
| Fermer le cabinet | fin de journée | déclenche P9 |

**Aucun levier n'est gratuit.** C'est la condition pour que le score mesure un arbitrage et non une
accumulation d'actions.

---

## 8. Indicateurs et traçabilité vers le score

| Indicateur | Calcul | Pilier |
|---|---|---|
| `attenteMoyenne` | moyenne des `tempsAttente` des patients partis | Accès |
| `tauxAbandon` | patients partis sans consultation / arrivés | Accès |
| `delaiRdv` | jours avant le prochain créneau disponible | Accès |
| `tauxErreur` | consultations en erreur / consultations (qualité 0 si aucune consultation) | Qualité |
| `suiviChroniques` | suivis réalisés / suivis attendus | Qualité |
| `satisfactionMoyenne` | moyenne des `satisfaction` ; un abandon compte comme un échantillon à 0 | Satisfaction |
| `margeJour` | recettes − charges variables − charges fixes au prorata | Viabilité |
| `fatigueMoyenne` | moyenne des `fatigue` | Bien-être |
| `heuresSup` | minutes au-delà de la vacation | Bien-être |
| `coordination` | `1 − (minutes mortes + minutes bloquées faute de salle) / minutes-personnel disponibles` ; temps mort = professionnel disponible sans patient alors qu'un patient éligible attend et qu'une salle admissible est libre (`day-metrics.ts`) | Titre |
| `resilience` | temps moyen (minutes) entre le pic de pression d'un événement actif (`file + (100 − satisfaction) / 100`) et le retour à une file ≤ 1 avec satisfaction ≥ 70 ; 0 si jamais dégradé, paliers `resilience` | Titre |
| `prudence` | moyenne de la marge (`margeJour`), du budget d'urgence (réparations + renforts cumulés) et de la conformité (échecs au contrôle surprise) | Titre |

Le détail des seuils et des pondérations est dans le [PRD §6](prd.md#6-système-de-score).

---

## 9. Événements du domaine

Un événement est un **fait horodaté qui modifie l'état**, jamais un retrait de points.

```
Evenement {
  id, type, debutTick, finTick?, severite
  modificateurs: { tauxArrivee?, disponibilite?, equipement?, dureeConsultation? }
  reponsesAttendues: Action[]
}
```

| Événement | Modificateurs |
|---|---|
| Vague de grippe | `tauxArrivee ×2,5`, `dureeConsultation +5`, contagion si salle d'attente saturée |
| Panne ECG | `equipement(ecg).operationnel = false` |
| Médecin en retard | `professionnel.disponible = false` pendant 90 min |
| Contrôle surprise | lit le **journal** des 4 h précédentes (attente, pauses, conformité) |
| Patient mystère | injecte un patient au parcours atypique (`equipementRequis`, circuit multi-étapes) |

Le **contrôle surprise** est le seul événement qui ne se joue pas au moment où il apparaît : il évalue
rétroactivement la discipline de la journée. Il rend la stratégie « tout sacrifier pour le débit »
coûteuse — c'est ce qui empêche l'optimum unique.

---

## 10. Règles de déterminisme

| Règle | Raison |
|---|---|
| Toute aléa passe par le PRNG seedé du domaine | reproductibilité |
| Aucun accès à l'horloge système dans `src/domain/` | simulation pilotable par le tick |
| Les itérations sur des collections sont **ordonnées** | évite les différences d'ordre |
| Les montants sont en entiers | évite les dérives de flottants |
| Un pas de simulation = `step(état, deltaTicks)` | testable, rejouable |

**Test de référence** : une simulation de 1 000 ticks avec une graine donnée doit produire un état final
**strictement identique** à chaque exécution, sur toute machine.

---

## 11. Ce que le modèle ne fait pas (assumé)

- Il ne modélise **aucune pathologie** : le motif est une catégorie de parcours.
- Il ne simule **aucune décision thérapeutique**.
- Il n'a **aucune prétention épidémiologique** : la vague de grippe est un pic de charge, pas un modèle.
- Il ne représente **aucune donnée personnelle réelle**.

Ces limites sont documentées pour être **défendues**, pas excusées : elles recentrent le jeu sur son objet,
l'organisation, et écartent tout risque de contenu assimilable à un avis médical.
