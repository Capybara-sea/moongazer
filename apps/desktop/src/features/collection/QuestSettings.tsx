// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { Settings2 } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { Switch } from "@/components/Switch"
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
    <Popover>
      <Button
        variant="ghost"
        className="btn-own-bg h-[26px] min-w-0 gap-1.5 rounded-full border border-border px-2.5 font-normal text-[12px] text-foreground"
      >
        <Settings2 aria-hidden size={13} className="text-(--accent-text)" />
        {t.settings}
      </Button>
      <Popover.Content placement="bottom start" offset={6} className="pop w-[340px]">
        <Popover.Dialog
          aria-label={t.settingsLabel}
          className="pop-pad gap-0 p-4 text-[13px] outline-none"
        >
          <h3 className="font-semibold">{t.settingsLabel}</h3>
          <p className="mt-0.5 mb-2 text-[12px] text-muted">{t.settingsLine}</p>
          {rows.map(row => (
            <div key={row.name} className="flex items-center justify-between gap-3 py-1.5">
              <span className="flex min-w-0 flex-col">
                <span>{row.name}</span>
                <span className="text-[12px] text-muted">{row.hint}</span>
              </span>
              <Switch checked={row.on} label={row.name} onChange={row.set} />
            </div>
          ))}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
