// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { Grid3x3, LayoutGrid, type LucideIcon, Plus } from "lucide-react"
import { ViewToggle } from "@/components/ViewToggle"
import type { Account } from "@/domain/account"
import type { Plan } from "@/domain/plan"
import { text } from "@/i18n"
import { type PlannerView, usePlannerViewStore } from "@/stores/plannerViewStore"
import { PlanMenu } from "./PlanMenu"
import { PlannerSettings } from "./PlannerSettings"
import type { Selecting } from "./useSelecting"

const t = text.planner
const VIEWS: readonly { value: PlannerView; label: string; icon: LucideIcon }[] = [
  { value: "cards", label: t.views.cards, icon: LayoutGrid },
  { value: "compact", label: t.views.compact, icon: Grid3x3 },
]

type Props = {
  uid: number
  plan: Plan
  account: Account
  selecting: Selecting
  onAdd: (kind: "character" | "weapon") => void
}

/** The page's controls: the view, what is done to the whole plan, and adding to it. */
export function PlannerToolbar({ uid, plan, account, selecting, onAdd }: Props) {
  const view = usePlannerViewStore(s => s.view)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ViewToggle
        label={text.views.label}
        value={view}
        options={VIEWS}
        onChange={usePlannerViewStore.getState().setView}
      />
      <PlanMenu uid={uid} plan={plan} account={account} selecting={selecting} />
      <PlannerSettings plan={plan} />
      <Button variant="primary" onPress={() => onAdd("character")}>
        <Plus aria-hidden size={15} />
        {t.addCharacter}
      </Button>
      <Button variant="secondary" onPress={() => onAdd("weapon")}>
        <Plus aria-hidden size={15} />
        {t.addWeapon}
      </Button>
    </div>
  )
}
