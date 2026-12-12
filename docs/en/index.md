---
layout: home

hero:
  name: CloisonOS
  text: No need for a plan B.
  tagline: A router/firewall distribution derived from FreeBSD, hardened for SecNumCloud and the ANSSI BP-028 guide, level E.
  actions:
    - theme: brand
      text: GitHub repositories
      link: https://github.com/Cloison-OS
    - theme: alt
      text: Security
      link: /en/security

features:
  - title: API first
    details: Everything goes through the API (cloison CLI, OpenTofu provider, Ansible), never through manual file edits.
  - title: Compiled-in hardening
    details: What is not compiled in cannot be enabled.
  - title: Deployed as code
    details: Immutable image, cloud-init compatible initialisation, secrets pulled from OpenBao.
  - title: Native isolation
    details: Multi-tenant isolation with Enclaves (VNET jails) and Perimeters (FIBs).
---

## Project status

CloisonOS is in the **design** phase: no release has been published yet. Architecture decisions are recorded as ADRs.

Technical stack: FreeBSD, ZFS, pf, BIRD2, strongSwan (IKEv2 only).
