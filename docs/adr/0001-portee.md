# ADR-0001 — Portée du jeu : une maison de santé, une journée, cinq jours

- **Statut** : accepté
- **Date** : 2026-12-01
- **Décideurs** : QASSI, HACHIM

## Contexte

Le sujet impose un jeu sérieux de simulation et de gestion sur un domaine attribué : **« service de santé »**.
Ce domaine est trop vaste pour être modélisé fidèlement en 27 jours (hôpital, urgences, SAMU, pharmacie,
laboratoire, EHPAD…). Il faut choisir un sous-domaine suffisamment **riche en contraintes** pour que la
gestion ait du sens, et suffisamment **borné** pour être modélisé correctement.

Contraintes connues :

- la fidélité du modèle de domaine est explicitement évaluée ;
- le jeu doit être interactif et le joueur doit influer **significativement** sur la simulation ;
- il faut un mécanisme de score adapté au domaine ;
- la complexité graphique n'est pas prioritaire ;
- deux personnes, ~30–40 h chacune, cinq milestones dont un rendu intermédiaire.

## Décision

Nous modélisons une **maison de santé pluriprofessionnelle française** (médecins généralistes, un
spécialiste, infirmier, secrétaire, technicien), sur :

- **1 journée = 8 h simulées**, 1 tick = 1 minute, vitesse réglable ;
- **1 campagne = 5 journées liées**, avec transmission de la trésorerie, de la fatigue, de l'équipement
  et de la réputation ;
- une **orientation organisationnelle stricte** : le jeu simule des parcours et des arbitrages, **jamais
  un diagnostic ni une décision médicale**.

Le score est un indice composite à cinq piliers (accès, qualité, satisfaction, viabilité, bien-être),
avec pénalité de négligence et états d'échec.

## Justification

1. **Richesse en contraintes réelles** : files d'attente, priorisation, ressources partagées, planning,
   budget, conformité — sans avoir besoin d'inventer des mécaniques artificielles.
2. **Tension authentique** : l'accès, la qualité, la satisfaction, la viabilité et le bien-être du personnel
   sont réellement en conflit dans les soins primaires. Le jeu peut donc enseigner quelque chose de vrai.
3. **Périmètre modélisable** : un cabinet tient dans un graphe de salles et de ressources, sans simulation
   épidémiologique ni données médicales.
4. **Recevabilité** : en excluant explicitement le diagnostic, on écarte tout contenu assimilable à un avis
   médical et on garde le jeu défendable devant un jury.

## Alternatives écartées

| Alternative | Raison du rejet |
|---|---|
| Urgences hospitalières | modèle plus riche, mais périmètre trop large pour 27 jours ; risque de modèle superficiel |
| SAMU / régulation d'ambulances | très fort en gameplay spatial, mais modélisation du routage et des priorités trop coûteuse |
| Pharmacie / laboratoire | domaine plus étroit, moins de tensions de gestion simultanées |
| Hôpital complet | ingérable en temps imparti ; conduirait à un modèle creux |

## Conséquences

**Positives**

- Un modèle de domaine qu'on peut expliquer intégralement et défendre à l'examen.
- Une boucle de jeu courte (10–15 min par journée) adaptée aux TPs et à la démonstration vidéo.
- La campagne de 5 jours donne de la profondeur sans exiger 20 journées de contenu.

**Négatives / coûts**

- La transmission d'état entre journées complexifie le moteur (fatigue, trésorerie, réputation).
- Le choix d'une journée courte impose un rythme dense : chaque événement doit être lisible vite.
- La campagne de 5 jours suppose un équilibrage soigné (M3), donc un outil de simulation batch.

**Réversibilité** : moyenne. Le domaine est paramétré par configuration ; changer de sous-domaine exigerait
en revanche de réécrire les systèmes métier.
