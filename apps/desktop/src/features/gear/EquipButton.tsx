// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Shirt } from "lucide-react"
import { useState } from "react"
import type { Artifact } from "@/domain/good"
import { type EquipJob, equipJob } from "@/domain/ingameEquip"
import { text } from "@/i18n"
import { formatNumber } from "@/lib/format"
import { WINDOWS } from "@/lib/platform"
import { useCurrentAccount } from "@/stores/accountStore"
import { useEquipStore } from "@/stores/equipStore"

const t = text.ingame.equip

type Wanted = { characterKey: string; picks: Artifact[] }

/** Asks to put the pieces suggested for the character on it in the game. */
export function EquipButton({ isDisabled, ...wanted }: Wanted & { isDisabled: boolean }) {
  return <Ask wanted={[wanted]} label={t.button} isDisabled={isDisabled} inRow />
}

/** Asks to put the pieces suggested for each character on it in the game, in the given order. */
export function EquipAllButton({ wanted, isDisabled }: { wanted: Wanted[]; isDisabled: boolean }) {
  if (wanted.length === 0) return null
  return (
    <Ask wanted={wanted} label={t.buttonAll(formatNumber(wanted.length))} isDisabled={isDisabled} />
  )
}

type AskProps = { wanted: Wanted[]; label: string; isDisabled: boolean; inRow?: boolean }

/** `inRow`: in a character's details, beside its small buttons; otherwise in the toolbar. */
function Ask({ wanted, label, isDisabled, inRow }: AskProps) {
  const { account, snapshot } = useCurrentAccount()
  const [message, setMessage] = useState<string | null>(null)
  if (!WINDOWS || !account) return null
  const ask = () => {
    const uid = snapshot?.uid ?? null
    const jobs: EquipJob[] = []
    for (const { characterKey, picks } of wanted) {
      const job = uid === null ? null : equipJob(account, uid, characterKey, picks)
      if (!job) {
        setMessage(t.noData)
        return
      }
      if (job.pieces.length > 0) jobs.push(job)
    }
    setMessage(null)
    useEquipStore.getState().ask(jobs)
  }
  return (
    <>
      {message && <span className="text-(--warn) text-[12px]">{message}</span>}
      <Button
        variant={inRow ? "tertiary" : "outline"}
        size={inRow ? "sm" : "md"}
        isDisabled={isDisabled}
        onPress={ask}
      >
        <Shirt aria-hidden className="size-4" />
        {label}
      </Button>
    </>
  )
}
