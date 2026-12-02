// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DGP-Studio (https://github.com/DGP-Studio)

import { Button } from "@heroui/react"
import { LabeledSelect } from "@/components/LabeledSelect"
import { text } from "@/i18n"
import type { HutaoPreview, HutaoResult } from "@/lib/backend/hutao"
import { formatNumber } from "@/lib/format"
import { navigate } from "@/lib/route"
import { useAccountStore } from "@/stores/accountStore"
import { useWishStore } from "@/stores/wishStore"
import { datasetName } from "./HutaoDialog"

const t = text.hutao

export type ProjectAccount = { value: string; manual: boolean }

export function projectUid(value: string): number | null {
  const uid = value.trim()
  return /^[1-9][0-9]{8,9}$/.test(uid) ? Number(uid) : null
}

type ResultsProps = {
  preview: HutaoPreview
  results: HutaoResult[]
  masked: boolean
  onLeave: () => void
}

/** What each imported dataset came to, with a way to see it. */
export function ImportResults({ preview, results, masked, onLeave }: ResultsProps) {
  return (
    <ul className="flex flex-col gap-2" aria-live="polite">
      {results.map(result => {
        const dataset = preview.datasets.find(d => d.id === result.id)
        if (!dataset) return null
        const uid = dataset.kind === "wishes" ? dataset.uid : null
        return (
          <li
            key={result.id}
            className="flex items-center justify-between gap-3 border-(--separator) border-b pb-2"
          >
            <span className="min-w-0">
              <span className="block break-words font-medium">
                {datasetName({ ...dataset, uid: result.uid }, masked)}
              </span>
              <span className="text-xs text-muted">
                {t.resultLine(
                  formatNumber(result.added),
                  formatNumber(result.known),
                  formatNumber(result.skipped),
                )}
              </span>
            </span>
            {uid !== null && (
              <Button
                variant="secondary"
                onPress={() => {
                  useWishStore.getState().pickUid(uid)
                  onLeave()
                  navigate("wishes")
                }}
              >
                {t.viewWishes}
              </Button>
            )}
            {dataset.kind === "cultivation" && (
              <Button
                variant="secondary"
                onPress={() => {
                  // The planner shows the account picked at the lower left: that one, when it is listed.
                  const accounts = useAccountStore.getState()
                  if (accounts.accounts.some(g => g.uid === result.uid)) {
                    accounts.selectLogin(result.uid)
                  }
                  onLeave()
                  navigate("planner")
                }}
              >
                {t.viewPlanner}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function ProjectAccountPicker({
  account,
  options,
  masked,
  disabled,
  onChange,
}: {
  account: ProjectAccount
  options: { value: string; label: string }[]
  masked: boolean
  disabled: boolean
  onChange: (account: ProjectAccount) => void
}) {
  const uid = projectUid(account.value)
  return (
    <div className="flex flex-col items-start gap-1.5 px-2.5 pt-1.5">
      {options.length > 0 && (
        <LabeledSelect
          label={t.projectAccount}
          value={account.manual ? "manual" : account.value || "none"}
          options={[
            { value: "none", label: t.chooseProjectUid },
            ...options,
            { value: "manual", label: t.enterProjectUid },
          ]}
          onChange={choice =>
            onChange({
              value: choice === "manual" || choice === "none" ? "" : choice,
              manual: choice === "manual",
            })
          }
          isDisabled={disabled}
        />
      )}
      {(account.manual || options.length === 0) && (
        <label className="flex flex-col gap-1 text-xs">
          <span>{t.enterProjectUid}</span>
          <input
            type={masked ? "password" : "text"}
            inputMode="numeric"
            autoComplete="off"
            disabled={disabled}
            aria-invalid={account.value !== "" && uid === null}
            value={account.value}
            onChange={event => onChange({ manual: true, value: event.currentTarget.value })}
            className="h-9 rounded-[9px] border border-border bg-(--field-background) px-2.5"
          />
          {uid === null && <span className="text-muted">{t.uidFormat}</span>}
        </label>
      )}
    </div>
  )
}
