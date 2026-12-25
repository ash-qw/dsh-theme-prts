# Third-Party and Franchise Material Notices

English | [简体中文](THIRD_PARTY_NOTICES.zh-CN.md)

This file records provenance and licensing boundaries only. It does not establish or imply permission to include, publish, or redistribute any third-party material listed below.

## Signal interference

The independent SVG implementation in `src/client/signal-glitch.js` draws on the displacement texture and RGB channel sampling techniques in [PixiJS GlitchFilter](https://pixijs.io/filters/docs/GlitchFilter.html) from `pixi-filters` 6.1.5 (MIT). The package includes no PixiJS runtime or shader source.

## Menu display lettering

- Files: `src/assets/menu-lettering/rail.svg` uses Saira Stencil One Regular from the Google Fonts repository; `captions.svg` uses Orbitron Bold from `theleagueof/orbitron`. `header.svg` uses Montserrat SemiBold from the font authors' `JulietaUla/Montserrat` repository, not a copy of the official website's font. All three assets contain fixed-label vector outlines only.
- Source copyright, complete SIL Open Font License 1.1 texts, source hashes, and conversion details are retained in `src/assets/menu-lettering/`. These are not official Arknights fonts.
- Only the required outlined labels are embedded at build time; no full font, font parser, external font request, or system-font dependency is included in the client. Body text and native interactions are unchanged.

## Timeline branch icon

The timeline dock and panel use the regular [Git Fork icon from Phosphor Icons 2.1.1](https://www.npmjs.com/package/@phosphor-icons/core/v/2.1.1), rotated with CSS. The original SVG and [MIT license](src/vendor/phosphor/LICENSE) are included in `src/vendor/phosphor/`. The client bundle also includes the license.

## Code

The JavaScript, CSS, build scripts, tests, and original DSH-specific vector interface work in this package are licensed under the MIT License in `LICENSE`.

## Arknights-identifying third-party material

“Arknights”, Rhodes Island, P.R.T.S., RIIC, and related names, characters, symbols, and visual identities are associated with their respective rights holders, including Hypergryph and the game's regional publishers.

The following packaged material is expressly excluded from the MIT License:

- The eight lines in `src/client/signal-lines.js` are excerpts from the Chinese story of Arknights, checked against the PRTS community wiki entries for [M8-8](https://prts.wiki/w/M8-8_苏醒，浮出梦乡/END) · [15-16](https://prts.wiki/w/15-16_永恒与此刻的误差/NBT) · [15-17](https://prts.wiki/w/15-17_“她”/BEG) · [15-20](https://prts.wiki/w/15-20_得以重回/END) · [15-21](https://prts.wiki/w/15-21_大地与一隅的归宿/NBT).
- The animated eye of Amiya in `src/client/signal-eye.js` was drawn from the maintainer’s recording of her animated Arknights outfit. The recording and its frames are excluded from the package.
- `src/assets/signals/*.webp` — The maintainer supplied one Priestess portrait and four story illustrations for the conversation Easter egg. The portrait was trimmed of transparent margins and converted to WebP along with three scenes. The fourth illustration (60_i25) is the reference for the animated eye in `src/client/signal-eye.js`. The corresponding reference pages are [portrait](https://arknights.wiki.gg/wiki/File:Priestess.png) · [window](https://arknights.wiki.gg/wiki/File:50_i16.png) · [gaze](https://arknights.wiki.gg/wiki/File:60_i25.png) · [hands](https://arknights.wiki.gg/wiki/File:Avg_8_9.png) · [deck](https://arknights.wiki.gg/wiki/File:Avg_ac8mi_Pre.png).
- `src/assets/faction-emblems/*.png` — unmodified transparent faction marks obtained from Hypergryph's public Arknights official page (`https://ak.hypergryph.com/`) for Rhodes Island, Lungmen, Penguin Logistics, Rhine Lab, and Reunion. Public accessibility of the source files does not itself grant reuse or redistribution rights;
- `src/assets/rhodes-dsh.svg` — a derivative redraw based on the recognizable Rhodes Island emblem and used by the P.R.T.S. top bar;
- `src/assets/session-pins/*.svg` contains simplified illustrations for pinned sessions. The reference images are not bundled.
  - Chi Xiao uses the [modern design sheet](https://arknights.wiki.gg/wiki/File:Chi_Xiao_full_size.jpg) for its silhouette and [Ch’en’s Elite 2 artwork](https://prts.wiki/w/陈) for its red accent. The Amiya marker draws on both poses of Guard Amiya’s [“于万千宇宙之中” outfit](https://prts.wiki/w/时装回廊/忒斯特收藏#于万千宇宙之中), illustrated by 三目YYB.
  - The Skadi marker’s silhouette and colors draw on [Skadi’s artwork](https://prts.wiki/w/斯卡蒂).
  - Lappland’s paired swords draw on the [operator design sheet](https://arknights.wiki.gg/wiki/File:Lappland_Concept_Art.png) on page 181 of [明日方舟官方美术设定集 VOL.1 RESET](https://prts.wiki/w/明日方舟官方美术设定集VOL.1_RESET). The name “幼狼的牙齿” comes from [Lappland’s module story](https://prts.wiki/w/拉普兰德#“幼狼的牙齿”).
  - La Pluma’s scythe draws on the weapon design on page 55 of [明日方舟官方美术设定集 VOL.3](https://prts.wiki/w/明日方舟官方美术设定集VOL.3#目录) and [La Pluma’s original artwork](https://prts.wiki/w/羽毛笔).
- `src/assets/prts-original-avatar.png` — the original 180×180 P.R.T.S. avatar obtained from the referenced Arknights Wiki page at `https://arknights.wiki.gg/wiki/File:PRTS.png`. The wiki page's fair-use designation is specific to that page and does not grant this package or its users permission to reuse or redistribute the image;
- `src/assets/task-stamp.png` — the unmodified 39×39 blue mission-stamp asset indexed at `https://prts.wiki/w/文件:任务_印章.png` and retrieved from `https://media.prts.wiki/1/1f/任务_印章.png` on 2026-11-25. Used only as the task-register heading decoration; the game's reward-stamp semantics are not added to DSH;
- franchise-identifying labels and UI motifs used to create the fan-theme presentation.

The P.R.T.S. avatar, faction marks, and derivative emblem are included only in the personal, non-commercial fan-theme build and are not relicensed. Free or non-commercial use does not itself establish permission from a rights holder.

No license to copy, modify, redistribute, sublicense, or commercially use the excluded material is granted by this project. Any permission required for that material must come from the applicable rights holder. This notice does not itself make inclusion or public distribution of the packaged material authorized.

## Affiliation and ownership

This project is unofficial and does not claim endorsement, affiliation, authorization, or ownership of the underlying franchise. All underlying character, artwork, symbol, trademark, and franchise rights remain with their respective rights holders, including Hypergryph and the game's regional publishers.

## Policy references

For reference, the Arknights global website publishes [Terms and Conditions of Re-creation](https://www.arknights.global/fankit/guidelines) and separate [Fan Kit Terms and Conditions of Use](https://www.arknights.global/fankit/precautions). Those terms may change, may be region- or material-specific, and do not constitute project-specific permission for this package.

## Rights-holder requests

An applicable rights holder or authorized representative may submit a removal or attribution request through the repository's issue tracker. To help identify and review the request, it should identify the requester, the affected files or material, the relevant rights, and a means of follow-up contact.

After receiving a verifiable request, the project maintainer will review it promptly and may suspend public distribution of an affected release, remove or replace the relevant material, or update attribution and provenance records. This process does not imply that the material was previously authorized and does not limit or waive any rights or remedies of a rights holder.

## PRTS hand, text and resize cursors

- Files: `src/assets/cursors/prts-hand*.png`, `prts-link*.png`, `prts-text*.png`, `prts-resize-*.png`, `prts-grab.png`, `prts-grabbing.png`, `prts-not-allowed.png` and `animation.json`.
- Source: embedded `PRTS-Replica-v8-96x-normal.cur`, `normal_hold.cur`, `normal_press.ani`, `normal_release.ani`, `beam.cur`, `beam_click.ani`, `link.cur`, `link_hold.cur`, `link_press.ani`, `link_release.ani` and `sel_1_static.cur` through `sel_4_static.cur` resources in `程序文件/PRTS-Setup.exe` from [crowninggg/prts-cursor v1.1.4, PRTS-Windows-1.1.4.zip](https://github.com/crowninggg/prts-cursor/releases/tag/v1.1.4), retrieved 2026-10-09. Resources were read without executing the installer.
- Adaptation: each 96×96 hand frame is cropped to (18, 10, 82, 84) and resized to 42×48. Source hotspot (28, 20) maps to (7, 6). ANI frame durations are preserved in the manifest; terminal 60-second hold frames are represented by static held/resting states at runtime. Text frames retain the full 96×96 canvas, resized to 48×48 with hotspot (24, 24). Link frames are cropped to (18, 10, 96, 96), resized to 51×56 with hotspot (7, 7), retaining the arrow. The four static resize cursors retain the full canvas, resized to 32×32 with hotspot (16, 16). Text click frames remain in the source archive but are no longer bundled or played. Continuous text-loop variants are not included.
- Upstream Credits.txt describes an unofficial personal derivative tool and attributes Arknights character/interface assets to their original rights holders. No explicit redistribution license for this artwork was found in the inspected package. This artwork is excluded from this project's MIT license; inclusion does not grant rights to the underlying artwork.

- Grab and unavailable assets added on 2026-10-12 from the same release: `grab_enter_0011.cur` and `grab_loop_0000.cur` provide static grab/grabbing states, cropped to (18, 40, 86, 96) and resized to 45×37 with a web hotspot at the hand center (22, 19). `unavail1_static.cur` provides the unavailable state, cropped to (18, 10, 96, 96) and resized to 51×56 with hotspot (7, 7). The installer was not executed; loop animations are not played.

## Markdown preview rendering

Session hover previews use [markdown-it](https://github.com/markdown-it/markdown-it) 14.3.3 (MIT).
The browser build includes entities, linkify-it, mdurl, punycode.js, and uc.micro.
Their copyright and license notices are retained in the generated lib/client.js.
This is a build-time dependency; DSH does not need to install it separately at runtime.
Raw HTML and remote image loading are disabled in previews.

## React Bits — GlassSurface

- Author: David Haz
- Source: https://github.com/DavidHDev/react-bits/tree/main/src/content/Components/GlassSurface
- Retrieved: 2026-10-17
- License: MIT + Commons Clause License Condition v1.0. This is not plain MIT.
- The upstream-derived component, CSS and full license are included in `src/vendor/react-bits/`. The browser build uses the scoped CSS for the decorative plate behind the native message composer.
- The composer uses native 5px backdrop blur and a 50% background tint. CSS draws the notch, outline and sheen, and the plate mounts before the first paint.
- Attached composer menus reuse the host material plate with CSS tint and blur overrides.

## React Bits Comet Dial

- Reference: [Comet Dial](https://www.reactbits.dev/micro/comet-dial), upstream `src/content/Micro/CometDial/CometDial.jsx` and `CometDial.css` in [DavidHDev/react-bits](https://github.com/DavidHDev/react-bits), retrieved 2026-10-19.
- `src/client/opacity-dial.js` adapts the ring geometry and interaction design to the theme's DOM settings. It uses a short directional trail, direct percentage entry and commit-on-release persistence, without React, Motion or inertial value changes.
- The adapted component is subject to the upstream MIT + Commons Clause terms, reproduced in `src/vendor/react-bits/LICENSE.md`; it is not relicensed under this project's plain MIT license.
