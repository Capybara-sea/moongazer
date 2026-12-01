# Moongazer headless for Windows

Build both executables with `cargo build --locked --release -p moongazer-headless -p moongazer-ipc`.
Keep them in the same directory. Run the CLI from an ordinary Windows user
session. The binaries do not load Tauri.

Use `moongazer-cli --help` to list commands and `moongazer-cli <command> --help`
to read a command's options.

```powershell
.\moongazer-cli.exe start
.\moongazer-cli.exe status
.\moongazer-cli.exe import --uid 100000001 --file .\account.leyline.json
.\moongazer-cli.exe snapshot --uid 100000001 --section materials --max-age 86400
.\moongazer-cli.exe materials --uid 100000001 Primogem
.\moongazer-cli.exe materials --uid 100000001 | Select-String '^Primogem\s'
.\moongazer-cli.exe stop
```

The Core is the sole writer of `%LOCALAPPDATA%\MoongazerCore\moongazer-core.db`.
The desktop and CLI read the same Core account history. The desktop still
opens older history and UI settings stored in its original local database.
The control and snapshot commands reply in UTF-8 JSON with
`version`, `status` and `data`. A status other than `ok` exits nonzero.
Snapshot times are Unix milliseconds. A missing section has
`coverage: "unobserved"` and `data: null`. Incomplete game-data coverage is
reported as `partial`.

Moongazer desktop connects to the same per-user Core at startup. It reuses a
running Core or starts one in the background. Core owns the continuous sync
supervisor, capture helper, and newly imported snapshots. When continuous
sync is already running, a CLI sync request waits for its next matching
login through that capture. Under Settings → Background
service, Keep Core running defaults to on. Turning it off stops Core when
the app quits. Closing to the tray leaves it running, and restarting the
desktop reuses the same Core.

The desktop release includes Core. For development, place the compiled
`moongazer-core.exe` in `target/headless` with the capture pack documented
below, or next to the desktop executable with its pack.

`materials` prints tab-separated material keys and counts with no header.
Pass an exact, case-sensitive key to print just its count. Both forms accept
`--max-age SECONDS`. Missing keys and snapshot errors go to stderr and exit
nonzero.

```powershell
.\moongazer-cli.exe characters --uid 100000001 --name RaidenShogun
.\moongazer-cli.exe artifacts --uid 100000001 --slot circlet --main-stat critRate_ --set EmblemOfSeveredFate
.\moongazer-cli.exe weapons --uid 100000001 --character RaidenShogun --rarity 4
```

The inventory commands print UTF-8 TSV with no header, one row per item.
Filters combine with AND. A valid query with no matches prints no rows.
All three accept `--max-age SECONDS`. An unobserved section is an error.
Partial snapshots return known rows and report `snapshot_partial` on stderr.

| Command | Other filters | Columns |
|---|---|---|
| `characters` | `--name`, `--element`, `--weapon-type`, `--min-level` | character key, element, weapon type, level, ascension, constellation, base normal attack, base skill, base burst |
| `artifacts` | `--slot`, `--character`, `--main-stat`, `--set` | slot, equipped character, main stat, set, rarity, level, locked, substats |
| `weapons` | `--name`, `--weapon-type`, `--rarity`, `--character`, `--min-level` | weapon key, type, rarity, level, ascension, refinement, equipped character, locked |

Use `unequipped` to filter items in the bag. It is also the equipment column
value for those items. Use `Traveler` as the character name to match Traveler
elements. An artifact substat is written as `key=value/initialValue`. Pending
substats use a `pending:` prefix in the same comma-separated cell. A missing
initial value or metadata field is printed as `-`.

The headless capture pack includes `inventory-catalog.json`, generated from
the same pinned item names used by the desktop app. It supplies the Chinese
names and filter aliases, plus character elements and weapon types and rarity.
Basic queries by GOOD keys also work without the catalog. A Core that supports
the optional artifact query sends only matching rows and the fields used by
the CLI. The CLI can filter full replies from older Core builds. The
`snapshot` command continues to output the full section as JSON.

For live sync, run `cargo xtask pack-headless` with the project's documented
build prerequisites, then place the two executables under `target/headless`,
beside the resulting `capture-pack` directory. The Core checks the pack
against the pinned decoder.
For first-time local authorization, run `sync start --uid <UID> --authorize`
and approve the Moongazer capture helper in Windows. Subsequent starts without
`--authorize` use that helper's Core-specific grant and return an error if it
is unavailable. Record the session ID returned after the capture helper is
ready, then log into the chosen account. `sync wait --session <ID>` returns
when that login's snapshot has been saved. Capture closes after a matching
snapshot or timeout, and Core stays available for queries. Use
`sync stop --session <ID>` to cancel that capture or `stop` to shut down Core.
