// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { CardHeader } from "@/components/CardHeader"
import { Panel } from "@/components/Panel"
import type { Artifact } from "@/domain/good"
import type { DamageResult } from "@/domain/loadouts/damageSearch"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { setLabel } from "./labels"

const t = text.loadouts
type Props = {
  answer: DamageResult
  inventory: Artifact[]
  skipped?: number
  checking: boolean
  failed: boolean
  onToggle: () => void
}

export function SetComparison({ answer, inventory, skipped, checking, failed, onToggle }: Props) {
  const { tested, total, unavailable, leaders } = answer
  const complete = tested === total && !checking
  const showCounts = !checking || answer.checking
  const verified = complete && !unavailable && !skipped
  const title = !leaders.length ? t.noDamageYet : verified ? t.bestDamage : t.bestSoFar
  return (
    <Panel>
      <CardHeader title={title}>
        {!complete && (
          <Button className="btn-s text-[12px]" variant="outline" onPress={onToggle}>
            {checking ? t.stop : t.verifyAll}
          </Button>
        )}
      </CardHeader>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(178px,1fr))] gap-2">
        {leaders.map(({ indices, damage }, i) => {
          const pieces = indices.map(index => inventory[index]).filter(p => !!p)
          return (
            <div
              key={indices.join(",")}
              className={cn(
                "flex flex-col justify-between gap-1.5 rounded-xl p-3",
                i === 0 ? "bg-(--accent-soft) text-(--accent-text)" : "bg-surface-secondary",
              )}
            >
              <span className="text-balance font-medium text-[13px]">{setLabel(pieces)}</span>
              <span className="tabular font-semibold text-[20px]">{formatNumber(damage)}</span>
            </div>
          )
        })}
      </div>
      <p className="text-[12px] text-muted" role="status">
        {showCounts && <>{t.damageCoverage(formatNumber(tested), formatNumber(total))} </>}
        {checking ? t.checkingSets : !complete ? t.quickSets : ""}
        {showCounts && !!unavailable && <> {t.unmeasured(formatNumber(unavailable))}</>}
      </p>
      {!!skipped && (
        <p className="text-[12px] text-(--warn)">{t.missingArtifactData(formatNumber(skipped))}</p>
      )}
      {failed && (
        <p role="alert" className="text-[12px] text-(--err)">
          {t.calcFailed}
        </p>
      )}
    </Panel>
  )
}
