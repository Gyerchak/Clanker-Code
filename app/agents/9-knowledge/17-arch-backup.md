---
title: Arch / CachyOS backup recipe
summary: Plan a restorable Arch or CachyOS backup
---

Record the actual bootloader, filesystem layout, mount table, subvolumes, mirrors, services and timers. Preserve system configuration and selected home data with permissions, ownership, links, ACLs and extended attributes. Make exclusions explicit, checking that application data is recoverable elsewhere. Protect sensitive material with encryption throughout backup and restore.

Capture installed packages, repository priority and foreign packages separately. Include relevant Flatpak and language package inventories. Keep a package manifest, repeatable restore steps and a README explaining the order and purpose of each part.

Compare source and backup inventories with appropriate access, account for unreadable files and check shell scripts with `bash -n`. Rehearse restoration in an isolated destination and distinguish a successful copy from a verified restore.
