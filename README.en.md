# P.R.T.S. theme for DeepSeek Harness

[简体中文](README.md) · [User guide](docs/guide.en.md) · [More screenshots](https://github.com/ash-qw/dsh-theme-prts/tree/main/docs/screenshots) · [Changelog](CHANGELOG.md)

An unofficial Arknights fan theme for personal, non-commercial use with DSH Web and the official desktop client. Switch between classic replies and Baker chat bubbles, preview other sessions on hover, and customize backgrounds, avatars, and particle emblems.

![Baker conversation in dark mode with workspace cards, avatars, and chat bubbles](https://raw.githubusercontent.com/ash-qw/dsh-theme-prts/main/docs/screenshots/prts-baker-dark.png)

## Compatibility

**Versions allowed to load the theme.** The current source supports DSH release candidates starting at `rc.1` in both the `0.3.0` and `0.4.0` series. The declared range is `>=0.3.0-rc.1 <0.3.0 || >=0.4.0-rc.1 <0.4.0`. Stable releases and other version lines require separate review. The published theme `5.4.0` supports only `0.3.0` release candidates.

**Tested on Web.** In an isolated `0.4.0-rc.1` Web environment, we verified theme loading, both settings entry points, persistence of the theme toggle, authentication for asset APIs, sidebar menus, and the trajectory background. Earlier builds were tested on `0.3.0-rc.1` through `0.3.0-rc.5`. Later RCs may have compatibility issues until tested. The desktop client uses the same package and has yet to be tested on a physical device. For older hosts, see the [historical version table](#historical-versions).

## Install and enable

Run this command in your DSH Web environment. Run it again to update to the latest stable release.

```bash
npx @deepseek-ai/dsh plugin --profile web add @ash-qw/dsh-theme-prts
```

1. Restart DSH Web or the desktop client. **The theme is off by default on first install.**
2. Open **Settings → P.R.T.S.** and enable the theme. You can also select the theme in the component list on the plugin details page.
3. Click the **Rhodes Island emblem** in the upper left to choose a conversation style, change the background, or import a theme.

[Avatars](docs/guide.en.md#conversations-and-avatars) · [Backgrounds](docs/guide.en.md#backgrounds) · [Session previews](docs/guide.en.md#session-previews) · [Import and backup](docs/guide.en.md#import-and-backup) · [AI tools](docs/guide.en.md#ai-tools)

## Recovery and removal

If the Web interface becomes unusable, append `?prts-safe=1` to the URL, or `&prts-safe=1` if it already has a query string. Safe mode pauses the theme only on this page. To keep it off, disable `@ash-qw/dsh-theme-prts` on the DSH Plugins page before removing the parameter. Clearing the browser cache will not reset server preferences.

To uninstall from Web, run the following command and restart the service.

```bash
npx @deepseek-ai/dsh plugin --profile web remove @ash-qw/dsh-theme-prts
```

## Historical versions

These DSH versions are no longer supported. Find your exact DSH version in the first column. To install theme `5.4.0`, upgrade DSH first.

| DSH version | Theme version | Guidance |
| --- | --- | --- |
| `0.2.3-alpha.3` | `4.5.0-next.1` | Prerelease |
| `0.2.2-rc.2`, `0.2.2-rc.3`, `0.2.2-rc.5` | `4.5.1` | Last release declaring support. Some combinations have known issues. |
| `0.2.2-rc.1` | `3.2.1` | Pin this version |
| `0.2.1-rc.3`, `0.2.1-rc.5` | `2.7.2` | Last release declaring support |
| `0.2.1-rc.2` | `2.6.1` | Pin this version and avoid `2.7.x` |
| `0.2.0-rc.2` | `1.4.2` | Pin this version |
| `0.1.7-rc.2` | `1.0.2` | Pin this version |
| `0.1.2`, `0.1.5` | `0.1.102` | Applies to both release lines |

For example, on DSH `0.2.2-rc.1`, install `@ash-qw/dsh-theme-prts@3.2.1`.

See the DSH `0.2.2` compatibility reports for [rc.2](https://github.com/ash-qw/dsh-theme-prts/blob/main/docs/compatibility-audit-2026-11-12.md), [rc.3](https://github.com/ash-qw/dsh-theme-prts/blob/main/docs/compatibility-audit-2026-11-13.md), [rc.5](https://github.com/ash-qw/dsh-theme-prts/blob/main/docs/compatibility-audit-2026-11-19.md).

## Development and licensing

Use Node.js 20.9 or newer. We recommend Node.js 24. Run `npm ci` after cloning. Each of the following checks builds the client once before running.

- `npm run check` runs the Node.js unit and integration tests, including loading the built plugin.
- `npm run test:coverage` measures coverage of `src` with Node.js 24. The minimums are 90% for lines, 83% for branches, and 85% for functions. The check also fails and lists any JavaScript modules missing from the report.
- Install Chromium with `npx playwright install chromium`, then run `npm run test:e2e` for interaction and screenshot tests on isolated fixtures. Use `npm run test:e2e:live` separately for `@live` tests against a real DSH instance.

See the [release process](https://github.com/ash-qw/dsh-theme-prts/blob/main/RELEASING.md) and [code license](LICENSE).

> [!IMPORTANT]
> This is an unofficial, personal Arknights fan theme. It is not affiliated with, sponsored by, authorized by, or endorsed by Shanghai Hypergryph Network Technology Co., Ltd. or any regional publisher.
>
> The MIT License covers only original code created for this project. Certain recognizable Arknights names, character images, emblems, and derivative material included in the package are outside the MIT grant. This project grants users no right to copy, modify, redistribute, sublicense, or commercially use that third-party material.
>
> Public availability of source material does not itself grant permission to reuse or redistribute it, and free or non-commercial use is not automatically authorized. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for provenance and licensing boundaries.
>
> This project and its release packages may be suspended, restricted, or have relevant material removed at any time in response to a rights-holder request, platform policy, or maintainer decision. Continued availability is not guaranteed.
