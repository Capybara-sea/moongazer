// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button } from "@heroui/react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { BackRow } from "@/components/BackRow"
import { text } from "@/i18n"
import { navigate } from "@/lib/route"
import type { Neighbors } from "./detail"

const t = text.characterDetail

/**
 * The way back to the list, and on the right the character's place in the list with the
 * previous and next buttons. Without an order only the way back shows.
 */
export function DetailHeader({ order }: { order?: Neighbors }) {
  return (
    <BackRow label={t.back} onPress={() => navigate("characters")}>
      {order && (
        <div className="flex items-center gap-2">
          <span className="tabular text-[12px] text-muted">
            {t.position(order.at, order.total)}
          </span>
          <Button
            variant="outline"
            onPress={() => navigate("characters", order.previous)}
            className="btn-s min-w-0 gap-0.5 pr-2 pl-1.5"
          >
            <ChevronLeft aria-hidden />
            {t.previous}
          </Button>
          <Button
            variant="outline"
            onPress={() => navigate("characters", order.next)}
            className="btn-s min-w-0 gap-0.5 pr-1.5 pl-2"
          >
            {t.next}
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </BackRow>
  )
}
