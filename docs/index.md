---
layout: home
title: CloisonOS, distribution routeur/pare-feu FreeBSD durcie et souveraine
titleTemplate: false
description: CloisonOS est une distribution routeur/pare-feu dérivée de FreeBSD, durcie pour SecNumCloud et le guide ANSSI BP-028 niveau E, pilotée par API et déployée as-code.

hero:
  name: CloisonOS
  text: No need for a plan B.
  tagline: Distribution routeur/firewall dérivée de FreeBSD, durcie pour une cible SecNumCloud et le guide ANSSI BP-028 niveau E.
  actions:
    - theme: brand
      text: Dépôts GitHub
      link: https://github.com/Cloison-OS
    - theme: alt
      text: Sécurité
      link: /securite
  image:
    src: /logo.svg
    alt: "Logo CloisonOS : bouclier avec tour crénelée, cadenas, mur de briques et arc bleu-blanc-rouge"

features:
  - title: API First
    details: Tout passe par l'API (CLI cloison, provider OpenTofu, Ansible), jamais par édition manuelle de fichiers.
  - title: Durcissement compilé
    details: Ce qui n'est pas compilé ne peut pas être activé.
  - title: Déployée as-code
    details: Image immuable, initialisation compatible cloud-init, secrets tirés d'OpenBao.
  - title: Cloisonnement natif
    details: Isolation multi-tenant par Enclaves (VNET jails) et Perimeters (FIB).
---

## État du projet

CloisonOS est en phase de **conception** : aucune version n'est encore publiée. Les décisions d'architecture sont consignées sous forme d'ADR.

Socle technique : FreeBSD, ZFS, pf, BIRD2, strongSwan (IKEv2 uniquement).
