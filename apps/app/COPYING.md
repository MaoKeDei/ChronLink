# Copying

本包是 ChronLink（竹络）的组件，上游署名与 GPL 合规信息集中见仓库根 [COPYING.md](../../COPYING.md)「上游署名 / Upstream attribution」节。

Copyright (c) 2026 猫星河 (maoxinhe) — 竹络 ChronLink

The source code in this package is licensed under the GNU General Public License, Version 3 only, provided in [LICENSE](./LICENSE).

Modrinth is a trademark of Rinth, Inc. and is referenced only to identify API and file-format compatibility. ChronLink is not affiliated with or endorsed by Rinth, Inc.

## Seed map attribution

The local Java seed-map engine uses [xpple/cubiomes](https://github.com/xpple/cubiomes), a fork of [Cubitect/cubiomes](https://github.com/Cubitect/cubiomes), Copyright (c) 2020 Cubitect, under the MIT License. Its complete source and license are retained in `vendor/cubiomes/`. Seed-map generation runs locally through xpple/cubiomes and the ChronLink native integration; the tool does not contact an external map service at runtime.

Some structure and biome icons in `apps/app-frontend/public/seed-map-assets/` were sourced from [MinecraftSearch](https://minecraftsearch.com). MinecraftSearch and the respective creators retain their rights in that artwork. The remaining marker, ore, and biome preview images depict Mojang's Minecraft content and are used for identification within this unofficial tool.

Minecraft is a trademark of Mojang Synergies AB. ChronLink is not affiliated with or endorsed by Mojang or MinecraftSearch.
