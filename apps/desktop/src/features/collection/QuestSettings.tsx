// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useShallow } from "zustand/react/shallow"
import { ShowOption, ShowSettings } from "@/components/ShowSettings"
import { text } from "@/i18n"
import { useQuestListStore } from "@/stores/questListStore"

const t = text.questPage

/** Which quests are listed, and whether every summary shows. */
export function QuestSettings() {
  const { onlyChosen, onlyOwned, peekAll } = useQuestListStore(
    useShallow(({ onlyChosen, onlyOwned, peekAll }) => ({ onlyChosen, onlyOwned, peekAll })),
  )
  const { setOnlyChosen, setOnlyOwned, setPeekAll } = useQuestListStore.getState()
  const rows = [
    { name: t.onlyChosen, hint: t.onlyChosenHint, on: onlyChosen, set: setOnlyChosen },
    { name: t.onlyOwned, hint: t.onlyOwnedHint, on: onlyOwned, set: setOnlyOwned },
    { name: t.peekAll, hint: t.peekAllHint, on: peekAll, set: setPeekAll },
  ]
  return (
    <ShowSettings title={t.settingsLabel} note={t.settingsLine}>
      {rows.map(row => (
        <ShowOption key={row.name} name={row.name} hint={row.hint} on={row.on} onChange={row.set} />
      ))}
    </ShowSettings>
  )
}
