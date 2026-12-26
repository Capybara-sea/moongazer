// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** Each tier's colors, from the first to pick, wherever a tier is named. */
export const TIER_TONES = [
  "bg-[color-mix(in_srgb,var(--err)_18%,transparent)] text-(--err)",
  "bg-[color-mix(in_srgb,var(--warn)_18%,transparent)] text-(--warn)",
  "bg-[color-mix(in_srgb,var(--ok)_18%,transparent)] text-(--ok)",
  "bg-(--accent-soft) text-(--accent-text)",
  "bg-(--purple-bg) text-(--purple-fg)",
] as const
