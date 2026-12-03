// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The welcome guide shown on the first run. */

import type { Text } from "@/i18n"

export const welcome: Text["welcome"] = {
  label: "Welcome guide",
  steps: ["Welcome", "General", "Auto sync", "Wishes", "Get started"],
  progress: (n: number, total: number) => `Step ${n} of ${total}`,
  title: "Welcome to Moongazer",
  intro:
    "Moongazer reads your Genshin Impact account data and saves it as snapshots, so every change is on record. Each setting below can be changed in Settings at any time (the update source on the About page), or skipped.",
  sync: {
    body: "While the game runs, Moongazer reads its network data and saves account snapshots automatically.",
    start: "Turn on auto sync",
    later: "You can also turn it on later on Home or at the bottom left of the side menu.",
  },
  wishes: {
    body: "When on, open the wish history in the game once, then click Update records on Moongazer's wishes page to read the full history.",
    needsSync: "Needs auto sync to be on.",
  },
  done: {
    tips: [
      "The bottom left of the side menu is the account and auto sync panel, for the connection status and switching accounts.",
      "If the game was already running when auto sync turned on, return to the title screen and enter again to read this login.",
      "Importing a Leyline file is optional; skip it if you do not know what it is.",
      "This guide can be opened again on the About page.",
    ],
  },
  skip: "Skip",
  back: "Back",
  next: "Next",
  finish: "Get started",
  reopen: "Open",
  reopenHint: "Shows the setup guide from Moongazer's first run again.",
}
