// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover, toast } from "@heroui/react"
import { ChevronDown, CircleCheck } from "lucide-react"
import { useState } from "react"
import { MenuHighlight } from "@/components/MenuHighlight"
import { notice } from "@/components/noticeToast"
import type { Account } from "@/domain/account"
import type { Plan } from "@/domain/plan"
import { importPlan, type PlanFile, planFileText, readPlanText } from "@/domain/planFile"
import { text } from "@/i18n"
import { exportPlanFile, getAppInfo, readPlanFile, toBackendError } from "@/lib/backend"
import { revealFile } from "@/lib/backend/wishes"
import { cn } from "@/lib/cn"
import { formatDate } from "@/lib/format"
import { usePlannerStore } from "@/stores/plannerStore"
import { ImportPlan } from "./ImportPlan"
import type { Selecting } from "./useSelecting"

const t = text.planner.file
const s = text.planner.select

const failed = (prefix: string, reason: string) =>
  toast(prefix, { description: reason, variant: "danger", timeout: 0 })

type Props = { uid: number; plan: Plan; account: Account; selecting: Selecting }

/**
 * What is done to the plan as a whole: selecting several goals, saving it as a
 * file, and bringing a file's goals into it, shown first.
 */
export function PlanMenu({ uid, plan, account, selecting }: Props) {
  const [open, setOpen] = useState(false)
  /** A file read for an account, till it is imported or dismissed. */
  const [read, setRead] = useState<{ uid: number; file: PlanFile } | null>(null)

  const save = async () => {
    setOpen(false)
    try {
      const { version } = await getAppInfo()
      const now = new Date()
      const path = await exportPlanFile(
        planFileText(plan, account, version, now),
        `moongazer-plan-${formatDate(now.getTime())}.json`,
      )
      if (path === null) return
      const name = path.split(/[\\/]/).at(-1) ?? path
      notice(CircleCheck, "success", t.exported(plan.goals.length), name, [
        { label: t.reveal, onPress: () => void revealFile(path).catch(() => {}) },
      ])
    } catch (error) {
      failed(t.exportFailed, toBackendError(error).message)
    }
  }

  const pick = async () => {
    setOpen(false)
    try {
      const content = await readPlanFile()
      if (content === null) return
      const file = readPlanText(content)
      if (typeof file === "string") failed(t.importFailed, t.problems[file])
      else setRead({ uid, file })
    } catch (error) {
      failed(t.importFailed, toBackendError(error).message)
    }
  }

  const row = (label: string, detail: string, run: () => void, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={run}
      className={cn(
        "pop-row flex flex-col items-start gap-px text-left",
        disabled ? "opacity-50" : "cursor-pointer",
      )}
    >
      <span>{label}</span>
      <span className="text-[11px] text-muted">{detail}</span>
    </button>
  )
  return (
    <>
      <Popover isOpen={open} onOpenChange={setOpen}>
        <Button variant="secondary" aria-haspopup="menu">
          {text.planner.manage}
          <ChevronDown aria-hidden className={cn("mg-chev size-3.5", open && "rotate-180")} />
        </Button>
        <Popover.Content placement="bottom end" offset={6} className="pop pop--menu w-[260px]">
          <MenuHighlight />
          <Popover.Dialog
            aria-label={text.planner.manage}
            className="pop-rows flex flex-col text-[13px] outline-none"
          >
            {row(
              s.start,
              s.startDetail,
              () => {
                setOpen(false)
                selecting.start()
              },
              plan.goals.length === 0 || selecting.selected !== undefined,
            )}
            <span aria-hidden className="mx-1.5 my-1 h-px bg-(--separator)" />
            {row(t.export, t.exportDetail, () => void save(), plan.goals.length === 0)}
            {row(t.import, t.importDetail, () => void pick())}
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      <ImportPlan
        // Not for another account switched to meanwhile.
        file={read?.uid === uid ? read.file : undefined}
        plan={plan}
        account={account}
        onClose={() => setRead(null)}
        onImport={(file, options) => {
          setRead(null)
          usePlannerStore.getState().change(p => importPlan(p, account, file, options))
        }}
      />
    </>
  )
}
