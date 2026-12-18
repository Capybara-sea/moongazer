// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Running as administrator, and applying gear and locking artifacts in the game. */

import type { Text } from "@/i18n"

export const ingame: Text["ingame"] = {
  settings: {
    title: "Administrator rights",
    grant: "Always run as administrator",
    grantHint:
      "Auto sync through pktmon and in-game actions need Moongazer to run as administrator; with this off, it restarts as administrator and Windows asks first. Confirm once when turning this on; after that, neither starting Moongazer nor launching the game from it asks. While it runs as administrator, other programs on this PC may also use Moongazer to gain administrator rights.",
    elevated: "Running as administrator.",
    notElevated: "Running without administrator rights.",
    grantStates: {
      outdated: "Moongazer was updated; it asks once more at the next start.",
      ready: "Allowed.",
    },
    unprotected:
      "Cannot allow this: it keeps a copy of Moongazer in the Program Files folder, which other programs may be able to change.",
    unprotectedLeft:
      "Moongazer no longer starts as administrator: the Program Files folder may be changed by other programs. The copy and its tasks are still there; turn this off to delete them.",
    folder: (folder: string) =>
      `Cannot allow this: the folder "${folder}" holds other files. Move them away and try again.`,
    declinedOn: "Administrator permission was not granted, so this stays off.",
    declinedOff: "No administrator permission; the copy and its tasks were not deleted.",
    failedOn: "Setup failed, so this stays off",
    failedOff: "Failed to delete the copy and its tasks",
    restartDeclined: "Administrator permission was not granted; Moongazer keeps running as before.",
    restartFailed: "Restarting as administrator failed",
  },
  lock: {
    title: (lock: boolean, n: number) =>
      `${lock ? "Lock" : "Unlock"} ${n} ${n === 1 ? "artifact" : "artifacts"} in the game`,
    risk: "This feature operates the game by simulating mouse clicks and key presses. Moongazer does not change the game's files or memory, but that does not mean there is no risk. Whether to use it is your decision, and the risk is yours.",
    acknowledge: "I understand, continue",
    before: "Before you start:",
    steps: [
      "The game's window is 16:9, with HDR off.",
      "Auto sync is on and you are in the game world.",
      'Once started, Moongazer switches to the game, opens the Artifacts tab of the Inventory and turns on "Show 5-star artifacts in order of acquisition". Let go of the mouse and leave it alone. Right-click or press Esc to stop at any time.',
    ],
    needElevation: "Moongazer has to run as administrator to send clicks to the game.",
    restart: "Restart as administrator",
    start: "Start",
    cancel: "Cancel",
    stop: "Stop",
    close: "Close",
    running: (done: number, total: number) => `Working: ${done} / ${total}`,
    runningHint:
      "Working in the game; leave the mouse alone. Right-click or press Esc to stop at any time.",
    doneAll: (n: number) => `Done: ${n}.`,
    partial: (done: number, total: number) => `Done: ${done} / ${total}.`,
    failures: {
      user: "The mouse moved or a stop key was pressed, so it stopped.",
      window: "The game's window left the front, moved, or is not 16:9, so it stopped.",
      input: "Windows did not take the simulated clicks, so it stopped.",
      cancelled: "Stopped.",
      notBag:
        "Could not open the Artifacts tab of the Inventory, so nothing was done. Go back to the game world and try again.",
      covered: "A dialog is open in the game, so nothing was done. Close it and try again.",
      notInOrder:
        'Could not turn on "Show 5-star artifacts in order of acquisition", so nothing was done.',
      noReply: "The game did not answer a click, so it stopped.",
      unexpected: "The game's answer was not the one expected, so it stopped.",
      unknown:
        "The inventory holds an artifact Moongazer has not read yet, so it stopped. Try again once auto sync has caught up.",
      notFound:
        "An artifact was not where it should be, so it stopped. Try again once auto sync has caught up.",
    } as Record<string, string>,
    changed: (piece: string) =>
      `The lock of "${piece}" may have been changed along the way; check it in the game.`,
    startErrors: {
      notReading: "Turn on auto sync and enter the game world first.",
      busy: "Another action is running.",
    } as Record<string, string>,
    startFailed: "Could not start",
  },
  suggest: {
    open: "Lock suggestions",
    title: "Lock suggestions",
    line: "Suggested by value, the highest to the characters selected; 5-star artifacts only. Equipped and starred artifacts are never suggested for unlocking. Untick the ones you do not want, then apply the rest in the game.",
    threshold: "Keep",
    atLeast: (grade: string) => `${grade} and up`,
    lockHead: (picked: number, total: number) => `To lock · ${picked} / ${total} selected`,
    unlockHead: (picked: number, total: number) => `To unlock · ${picked} / ${total} selected`,
    none: "None",
    lock: (n: number) => `Lock ${n} in game`,
    unlock: (n: number) => `Unlock ${n} in game`,
    close: "Close",
  },
  picker: {
    bar: "Lock or unlock in the game",
    pick: "Select",
    done: "Done",
    picked: (n: number) => `${n} selected`,
    pickShown: (n: number) => `Select the ${n} shown`,
    clear: "Clear selection",
    lock: "Lock in game",
    unlock: "Unlock in game",
    hint: "Only 5-star artifacts can be locked and unlocked in the game.",
    nothing: "The selected artifacts are already set that way.",
    noUid: "This snapshot has no UID, so nothing can be done in the game.",
    toggle: (name: string) => `Select ${name}`,
  },
}
