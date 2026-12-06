# Moongazer headless for Windows

Build both executables with `cargo build --locked --release -p moongazer-headless -p moongazer-ipc`.
Keep them in the same directory. Run the CLI from an ordinary Windows user
session. The binaries do not load Tauri.

Use `moongazer-cli --help` to list commands and `moongazer-cli <command> --help`
to read a command's options.

## Windows

From the directory where the Windows binaries are installed, run:

```powershell
.\moongazer-cli.exe init
```

This adds the directory to the current Windows user's PATH without administrator
privileges. Open a new terminal to use `moongazer-cli` by name.

### Examples in Windows PowerShell

```powershell
.\moongazer-cli.exe start
.\moongazer-cli.exe status
.\moongazer-cli.exe auto-sync status
.\moongazer-cli.exe auto-sync start --authorize
.\moongazer-cli.exe import --uid 100000001 --file .\account.leyline.json
.\moongazer-cli.exe snapshot --uid 100000001 --section materials --max-age 86400
.\moongazer-cli.exe materials --uid 100000001 Primogem
.\moongazer-cli.exe materials --uid 100000001 | Select-String '^Primogem\s'
.\moongazer-cli.exe stop
```

`auto-sync start` starts Core's continuous capture across game logins;
`auto-sync status` reports its state and `auto-sync stop` stops it. On first
use, add `--authorize` and approve the Windows elevation prompt. The grant is
remembered by default. Later runs can omit `--authorize` and use the saved
grant. This is separate from `sync start`, which captures one matching login.

The Core is the sole writer of `%LOCALAPPDATA%\MoongazerCore\moongazer-core.db`.
The desktop and CLI read the same Core account history. The desktop still
opens older history and UI settings stored in its original local database.
`snapshot` prints text by default. Use `--json` to write structured data to
stdout, or `--output FILE` to save it directly. List, section and day JSON
include `version`, `status` and `data`.
`sync start` prints just the session ID. `start`, `stop`,
`sync wait`, `sync stop` and `import` print one `key=value` pair per line.
`status` prints a readable Core and automatic-sync summary.
Default errors go to stderr, and failed commands exit nonzero.
List snapshot history or save a JSON result to a file:

```powershell
moongazer-cli snapshot --list --uid 100000001 --from 2026-12-01 --to 2026-12-03 --output history.json
moongazer-cli snapshot --uid 100000001 --section materials --output materials.json
```

With `--list`, omit `--uid` for all accounts, and omit either time bound for
an open range. Both bounds are inclusive and accept UTC calendar dates
(YYYY-MM-DD) or Unix milliseconds. The list is ordered newest first and
includes each row's ID, capture time, and whether raw data is available.
The terminal list is TSV, and section queries use the same TSV columns as
the inventory commands. An ID query prints field/value TSV with JSON Pointer
paths. `--output` writes the same JSON as `--json` and replaces an existing
file when the query succeeds. Use only paths you intend to overwrite.

Use snapshot IDs from the list to export complete raw GOOD/Leyline files or
compare two snapshots from the same account:

~~~powershell
moongazer-cli snapshot --id 55 --output before.json
moongazer-cli snapshot --id 56 --output after.json
moongazer-cli snapshot --diff 55 56
moongazer-cli snapshot --diff 55 56 --output diff.json
~~~

The first ID in a diff is the baseline. The terminal shows changed fields
grouped by section, with signed differences for comparable material counts.
File output keeps the full before and after values in JSON. If raw data has
been pruned, the export fails. A section missing from either snapshot is
unobserved. If a snapshot is marked partial, the comparison omits additions,
removals, and whole-section replacements. Characters match by key and
equipment by game GUID when available. Without unique IDs, an equipment list
is compared as a whole.

To summarize a Genshin game day, use the date when it starts at 04:00
China Standard Time (UTC+08:00):

~~~powershell
moongazer-cli snapshot --day 2026-12-02 --uid 100000001
moongazer-cli snapshot --day 2026-12-02 --uid 100000001 --json
moongazer-cli snapshot --day 2026-12-02 --uid 100000001 --full --output daily.json
moongazer-cli snapshot --day 2026-12-02 --uid 100000001 --state --json
~~~

The service includes the last available observation before the day as a
baseline, then walks saved snapshots and intermediate capture batches in
order. The next day's 04:00 is excluded. Numeric increases and decreases are
accumulated separately, and item additions, removals, and other field changes
are counted separately. The default excludes 1–3 star artifacts. Use
--full to include every star rating. The result reports incomplete comparisons
and unreadable observations. Changes between observations are only visible
if the capture recorded them. Use `--json` to print the structured response
to stdout, or `--output FILE` to write the same JSON to a file.

Add `--state` to read the last readable observation within the game day.
The response includes `observed_at` in Unix milliseconds, optional observed
account, task and exploration fields, and the challenge records held in that
snapshot. For example, `data.tasks.commissions.claimed` holds the observed
claim flag. A missing value is unobserved, and a day without a readable
observation returns `snapshot_missing`. The default output is field/value TSV.

Core stores the first full snapshot of each account's game day and saves
subsequent snapshots as patches against that day's first snapshot.
Individual snapshot IDs still export complete GOOD documents. Earlier
snapshots remain readable. Daily queries reuse persisted comparisons
between adjacent observations, filling missing comparisons on the first
query. Inserting or deleting an observation changes only the adjacent
comparisons that the query uses.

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

Generate shell completions with `moongazer-cli completions <bash|zsh|fish|powershell>`.
For Bash, source the generated script from your shell profile. For Zsh, save it
as `_moongazer-cli` in a directory listed in `$fpath`, then run `compinit`.
For Fish, save it as `~/.config/fish/completions/moongazer-cli.fish`. For
PowerShell, add the generated script to your `$PROFILE`.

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

## WSL

To use the same CLI from WSL, run one of these from Windows PowerShell:

```powershell
.\moongazer-cli.exe init --wsl
.\moongazer-cli.exe init --wsl Ubuntu
```

The first command uses the default WSL distribution. The second selects a
distribution by name. Use `wsl.exe --list --quiet` to list installed
distributions. Setup installs a launcher for the distribution's default user
at `~/.local/bin/moongazer-cli`. If that directory is missing from PATH, add
the following to your Bash or Zsh configuration and reopen the WSL shell:

```sh
export PATH="$HOME/.local/bin:$PATH"
```

The WSL launcher uses Windows interoperability to call the Windows CLI. It
converts Linux paths passed to `import --file` and `snapshot --output` to Windows paths.

### Examples in WSL Bash

Replace the sample UID with your game UID. On the first automatic sync start,
approve the Windows authorization prompt.

```bash
uid=100000001
moongazer-cli start
moongazer-cli status
moongazer-cli auto-sync start --authorize
moongazer-cli auto-sync status
```

After signing in to the game and saving a snapshot, query it from WSL:

```bash
moongazer-cli materials --uid "$uid" Primogem
moongazer-cli materials --uid "$uid" | grep -P '^Primogem\t'
moongazer-cli characters --uid "$uid"
moongazer-cli weapons --uid "$uid" --character unequipped
moongazer-cli artifacts --uid "$uid" --slot circlet
moongazer-cli snapshot --uid "$uid" --section materials --max-age 86400
```

To import a local Leyline file or stop automatic sync:

```bash
moongazer-cli import --uid "$uid" --file ./account.leyline.json
moongazer-cli auto-sync stop
```

For a one-time sync, run the first command before logging in and the second
after entering the game:

```bash
session=$(moongazer-cli sync start --uid "$uid" --authorize)
moongazer-cli sync wait --session "$session"
```
