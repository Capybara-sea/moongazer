// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { gradeOf } from "@/domain/artifactMark"
import { cn } from "@/lib/cn"
import { gradeTone } from "./gradeTone"

/** A piece's score to one decimal with its grade. */
export function ArtifactScore({ score, className }: { score: number; className?: string }) {
  const grade = gradeOf(score)
  return (
    <span className={cn("flex flex-none items-baseline gap-1.5 font-semibold", className)}>
      <span className="tabular">{score.toFixed(1)}</span>
      <span className={cn("text-[0.7em]", gradeTone(grade))}>{grade}</span>
    </span>
  )
}
