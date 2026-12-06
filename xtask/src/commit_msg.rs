// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

//! The `commit-msg` hook: a `type: subject` line of at most 72 characters.

use std::fs;

use anyhow::{Context, Result, bail};

const MAX_SUBJECT: usize = 72;
const SCISSORS: &str = "# ------------------------ >8 ------------------------";
/// Subjects git writes itself; they skip both checks.
const GENERATED_PREFIXES: &[&str] = &["fixup! ", "squash! ", "amend! ", "Revert \"", "Merge "];
const TYPES: &[&str] = &[
    "feat", "fix", "perf", "refactor", "style", "docs", "test", "build", "ci", "chore", "revert",
];

pub fn run(path: &str) -> Result<()> {
    let text = fs::read_to_string(path).with_context(|| format!("reading {path}"))?;
    let problems = check(&text);
    if problems.is_empty() {
        return Ok(());
    }
    for problem in &problems {
        eprintln!("commit message: {problem}");
    }
    bail!(
        "commit message rejected: start the subject with one of {} and a colon \
         (e.g. `fix: ...`), at most {MAX_SUBJECT} characters",
        TYPES.join(", ")
    );
}

/// The subject skips `#` lines like git's cleanup does.
fn check(text: &str) -> Vec<String> {
    let subject = text
        .lines()
        .take_while(|line| *line != SCISSORS)
        .find(|line| !line.starts_with('#') && !line.trim().is_empty());
    let Some(subject) = subject else {
        return vec!["the message is empty".to_owned()];
    };
    if GENERATED_PREFIXES.iter().any(|p| subject.starts_with(p)) {
        return Vec::new();
    }
    let mut problems = Vec::new();
    let len = subject.chars().count();
    if len > MAX_SUBJECT {
        problems.push(format!(
            "subject is {len} characters; keep it to {MAX_SUBJECT}"
        ));
    }
    if !typed(subject) {
        problems.push(format!(
            "subject `{subject}` doesn't start with a type such as `fix: `"
        ));
    }
    problems
}

/// `type: text`, `type(scope): text` or `type!: text`; the colon may be full-width.
fn typed(subject: &str) -> bool {
    let end = subject.find([':', '\u{FF1A}']).unwrap_or(0);
    let (head, rest) = subject.split_at(end);
    let rest = rest.chars().skip(1).collect::<String>();
    let head = head.strip_suffix('!').unwrap_or(head);
    let kind = match head.split_once('(') {
        Some((kind, scope)) => scope.ends_with(')').then_some(kind),
        None => Some(head),
    };
    kind.is_some_and(|kind| TYPES.contains(&kind)) && !rest.trim().is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typed_subjects_in_any_language_pass() {
        assert_eq!(
            check("fix: \u{4FEE}\u{590D}\n\n\u{4E2D}\u{6587}\n"),
            Vec::<String>::new()
        );
        assert_eq!(check("feat(ui): add\n"), Vec::<String>::new());
        assert_eq!(
            check("chore\u{FF1A}\u{53D1}\u{5E03}\n"),
            Vec::<String>::new()
        );
        assert_eq!(check("refactor!: drop it\n"), Vec::<String>::new());
    }

    #[test]
    fn untyped_or_long_subjects_are_rejected() {
        assert_eq!(check("Add guard\n").len(), 1);
        assert_eq!(check("fixes: x\n").len(), 1);
        assert_eq!(check("fix:\n").len(), 1);
        assert_eq!(check(&format!("fix: {}\n", "x".repeat(70))).len(), 1);
    }

    #[test]
    fn comments_and_the_verbose_diff_are_skipped() {
        let msg = format!("# note\nfix: x\n{SCISSORS}\n+y\n");
        assert_eq!(check(&msg), Vec::<String>::new());
        assert_eq!(
            check("# only a comment\n\n"),
            vec!["the message is empty".to_owned()]
        );
    }

    #[test]
    fn subjects_written_by_git_pass() {
        let original = "x".repeat(70);
        assert_eq!(check(&format!("fixup! {original}\n")), Vec::<String>::new());
        assert_eq!(
            check(&format!("Revert \"{original}\"\n")),
            Vec::<String>::new()
        );
        assert_eq!(
            check("Merge branch 'main' into dev\n"),
            Vec::<String>::new()
        );
    }
}
