// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { useState } from "react"
import { CardHeader } from "@/components/CardHeader"
import { CheckboxField } from "@/components/CheckboxField"
import { LabeledSelect } from "@/components/LabeledSelect"
import { Panel } from "@/components/Panel"
import { UidLine } from "@/components/UidLine"
import { text } from "@/i18n"
import type { Game, PickedGameFile } from "@/lib/backend/games"
import { formatNumber, shownUid } from "@/lib/format"
import { useAppearanceStore } from "@/stores/appearanceStore"
import { useGameStore } from "@/stores/gameStore"

const t = text.games

export function GameImport({ game, file }: { game: Game; file: PickedGameFile }) {
  const [index, setIndex] = useState(0)
  const [manual, setManual] = useState("")
  const [watch, setWatch] = useState(false)
  const masked = useAppearanceStore(s => s.maskUid)
  const busy = useGameStore(s => s[game].busy)
  const account = file.accounts[index]
  if (!account) return null
  const uid =
    account.uid ??
    (/^[1-9]\d{0,9}$/.test(manual) && Number(manual) <= 4294967295 ? Number(manual) : null)
  return (
    <Panel>
      <CardHeader title={t.preview}>
        {file.accounts.length > 1 && (
          <LabeledSelect
            label={t.account}
            value={String(index)}
            options={file.accounts.map((p, i) => ({
              value: String(i),
              label: shownUid(p.uid ?? 0, masked),
              hint: formatNumber(p.pulls),
            }))}
            onChange={key => setIndex(Number(key))}
            isDisabled={busy}
          />
        )}
        {account.uid !== null && <UidLine uid={account.uid} />}
      </CardHeader>
      {account.uid === null && (
        <label className="flex flex-wrap items-center gap-3 text-[13px]">
          <span>{t.missingUid}</span>
          <input
            type={masked ? "password" : "text"}
            inputMode="numeric"
            autoComplete="off"
            disabled={busy}
            value={manual}
            onChange={event => setManual(event.currentTarget.value.trim())}
            placeholder={text.account.uid}
            aria-invalid={manual !== "" && uid === null}
            className="mg-field h-9 w-[180px] rounded-[9px] border bg-(--field-background) px-2.5"
          />
          {manual !== "" && uid === null && <span className="text-(--err)">{t.invalidUid}</span>}
        </label>
      )}
      <div className="flex flex-wrap gap-5 text-[13px] tabular">
        {(["characters", "weapons", "gear", "pulls"] as const).map(
          k =>
            (account[k] > 0 || (k === "gear" && account.fullDiscs)) && (
              <span key={k}>
                {t[game][k]} {formatNumber(account[k])}
              </span>
            ),
        )}
        {game === "zzz" && account.gear > 0 && (
          <span>
            {t.below15} {formatNumber(account.below15)}
          </span>
        )}
      </div>
      {account.screen && <p className="text-[13px] text-(--warn)">{t.scanReplace}</p>}
      <p className="text-[12px] text-muted">
        {account.screen && game === "zzz" && account.gear > 0
          ? t.replaceRanks
          : account.pulls
            ? t.merge
            : account.fullDiscs
              ? t.snapshot
              : t.replace}
      </p>
      {!account.pulls && !account.screen && (
        <div className="flex flex-col items-start gap-2">
          <CheckboxField
            label={t.watch}
            checked={watch}
            onChange={value => {
              if (!busy) setWatch(value)
            }}
          />
          {watch && (
            <p className="text-[12px] text-muted">
              {file.series ? t.series : t.fixed} {t.single} {account.uid === null && t.bound}
            </p>
          )}
        </div>
      )}
      <div className="flex justify-end gap-3">
        <Button
          variant="tertiary"
          isDisabled={busy}
          onPress={() =>
            useGameStore.getState().update(game, { preview: undefined, error: undefined })
          }
        >
          {t.cancel}
        </Button>
        <Button
          isDisabled={busy || uid === null}
          onPress={() => {
            if (uid !== null)
              void useGameStore.getState().save(game, index, uid, !account.screen && watch)
          }}
        >
          {t.confirm}
        </Button>
      </div>
    </Panel>
  )
}
