// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The text color of an artifact score's grade: gold at the top, accent for the S grades. */
export function gradeTone(grade: string) {
  if (grade === "ACE" || grade === "MAX") return "text-(--gold-fg)"
  return grade.startsWith("S") ? "text-(--accent-text)" : "text-muted"
}
