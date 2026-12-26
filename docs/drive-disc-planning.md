# Drive Disc planning

The Drive Disc page and overlay share one worker result for an inventory snapshot and a set of
preferences. The page can rank upgrades, Routine Cleanup and tuning for the entire plan or one
Agent. Both views keep the roster's best stage visible independently of Agent selection or
recognition. The breakdown lists every Agent with a positive expected gain from each stage.
The overlay adds individual actions for a recognized, active Agent. Dismantling always uses the
entire plan. The analysis never modifies equipment.

## Inputs and units

Sunbringer, Remielle, Miyabi and Ye Shunguang start with λ = 1. Other Agents have λ = 0 and
are excluded. Each Agent has an editable damage estimate (initially 1.85 percentage points per
standard roll), λ (value of one percentage point of additional damage), and an optional minimum k.
The reference sample size for each set starts at 2,000 S-Rank discs and is shared across Agents.
Only manually entered preferences persist outside the inventory.

The inventory score uses substats alone. Divide each substat by its rank-specific roll size,
add the remaining expected rolls and multiply by the Agent's roll weights. A weighted S-Rank roll
is equivalent to 2.4 percentage points of CRIT Rate and scores 4.8 points. A and B use 1.6 and
0.8 percentage points respectively. This estimate excludes set bonuses, caps and λ.

The planner uses S-Rank discs. It checks main stats by slot and compares four pieces of one set
with two pieces of one eligible second set. Sunbringer requires CRIT Rate, Fire DMG and DEF%
in slots 4, 5 and 6. Her roll weights for CRIT Rate, CRIT DMG, DEF%, PEN and flat DEF are
1, 0.7, 0.7, 0.4 and 0.25. Her fixed 75.3% CRIT Rate plus CRIT Rate rolls and 35% of CRIT DMG
is capped at 128%, allowing for the secondary set's bonus. Her two-piece deductions in
`discPolicy.ts` are relative to Inferno Metal and expressed per disc. Miyabi also considers
Astral Voice and Hormone Punk. At her preset weights their 10% ATK bonus is worth 0.5 rolls
less per pair than 8% CRIT Rate assuming no overflow. Her preset treats Woodpecker Electro
and Polar Metal as equal and allows either Ice DMG or ATK% in slot 5. Other Agents use the
presets in `discPlans.ts` unless their policy overrides them. These weights and damage estimates
are approximations.

## Drop probabilities and rarity

`discDrops.ts` assigns slots 1 through 6 probabilities of 17.3%, 17.7%, 16.5%, 16.6%, 16.1%
and 15.8%. Main stat weights are normalized within each slot. Slots 1 through 3 are fixed.
The variable slots give HP%, DEF% and ATK% weights of 21, 21 and 18. Slot 4 adds CRIT Rate
and CRIT DMG at 12 each and Anomaly Proficiency at 15. Slot 5 adds PEN Ratio at 9 and
six elements at 6 each. Slot 6 adds Energy Regen at 9, Impact and Anomaly Mastery at 15 each.

The model assumes three starting lines 80% of the time and four otherwise. Each new line is
drawn by weight without replacement, excluding the main stat. Once four lines exist, each
upgrade hits one of them uniformly. For an owned disc, enumerate only the rolls remaining
from its current level and lines. For a fresh drop, integrate over both starts and all line
orders. These are modeling assumptions.

Let C be the scaled CRIT contribution in rolls and O the remaining weighted rolls. For each
possible final result, compare its score with an independent drop from the best reference set.

```text
score(k) = k C + O
p(k) = P(slot) P(main | slot) P(reference score(k) >= score(k) - set deduction)
peak rarity = 1 / min p(k),  k_min <= k <= 1
```

`discRarity.ts` sweeps the crossings of these linear scores, including ties in the tail.
A result meets the benchmark if peak rarity reaches the reference count for its set. The
benchmark chance sums the probability of those outcomes. Sunbringer's default range is
0.7 to 1 at 2,000 + 2,000. With custom counts and a known cap, 128 seeded trials sample
the two pools and compare the 15 legal slot splits on a shared grid of k values. Use the
smallest k reaching the cap on average, or 1 when unreachable. An uncapped Agent defaults
to 1. A manual minimum overrides calibration. Tuning contributes no draws to calibration.

## Inventory decisions

`discBuilds.ts` assigns each +15 disc once, respecting ownership. It maximizes filled positions
before weighted rolls within each build. Missing slots contribute zero. A dynamic program
tracks remaining CRIT room. The account search branches on conflicts over free discs and
reports an approximation if the 1,500-node budget runs out.

For one outcome, reserve other Agents' current allocations and optimize the receiving Agent's
legal build again with that disc available. The benefit is the positive increase in capped
weighted rolls times damage per roll times λ. The upgrade list sorts by expected benefit.
The chance of improvement sums outcomes with positive benefit. A shared disc contributes the
largest benefit across eligible Agents separately for each outcome. This estimates the next
single improvement. It excludes joint upgrades and chains of equipment transfers.

Dismantling requires a complete snapshot and an unlocked, known unequipped level 0 S-Rank disc
with valid stats. All eligible builds must be complete, allocation must finish within budget
and no outcome may improve any eligible build or meet its benchmark. Discs with no eligible
Agent are listed separately as outside the plan. They may have other uses.

## Sources

The 16 Routine Cleanup pairs in `discDrops.ts` follow the
[Game8 stage list](https://game8.co/games/Zenless-Zone-Zero/archives/455386).
The score per S-Rank drop averages both sets equally. Each set integrates the expected
benefit over slots, main stats and full upgrade outcomes, including zero gains for misses.
Random-slot tuning divides that set's expected benefit by three input discs. Fixed-slot
tuning divides the conditional benefit for that slot by six. Both keep main stats random.
The rankings assume the materials are available and exclude enhancement costs.
