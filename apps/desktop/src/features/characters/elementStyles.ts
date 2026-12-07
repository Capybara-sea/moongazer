// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import type { Element } from "@/domain/elements"

/** A tinted background and border in the element's color, for avatars and selected filters. */
export const ELEMENT_TINT: Record<Element, string> = {
  pyro: "border-(--el-pyro-line) bg-(--el-pyro-bg)",
  hydro: "border-(--el-hydro-line) bg-(--el-hydro-bg)",
  anemo: "border-(--el-anemo-line) bg-(--el-anemo-bg)",
  electro: "border-(--el-electro-line) bg-(--el-electro-bg)",
  dendro: "border-(--el-dendro-line) bg-(--el-dendro-bg)",
  cryo: "border-(--el-cryo-line) bg-(--el-cryo-bg)",
  geo: "border-(--el-geo-line) bg-(--el-geo-bg)",
}

/** The same for a selected FilterChip, whose fill and border are drawn on ::before. */
export const ELEMENT_CHIP: Record<Element, string> = {
  pyro: "before:border-(--el-pyro-line) before:bg-(--el-pyro-bg)",
  hydro: "before:border-(--el-hydro-line) before:bg-(--el-hydro-bg)",
  anemo: "before:border-(--el-anemo-line) before:bg-(--el-anemo-bg)",
  electro: "before:border-(--el-electro-line) before:bg-(--el-electro-bg)",
  dendro: "before:border-(--el-dendro-line) before:bg-(--el-dendro-bg)",
  cryo: "before:border-(--el-cryo-line) before:bg-(--el-cryo-bg)",
  geo: "before:border-(--el-geo-line) before:bg-(--el-geo-bg)",
}

/** Text in the element's color. */
export const ELEMENT_TEXT: Record<Element, string> = {
  pyro: "text-(--el-pyro)",
  hydro: "text-(--el-hydro)",
  anemo: "text-(--el-anemo)",
  electro: "text-(--el-electro)",
  dendro: "text-(--el-dendro)",
  cryo: "text-(--el-cryo)",
  geo: "text-(--el-geo)",
}
