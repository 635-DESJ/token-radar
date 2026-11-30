# Token Radar — make.fun token-radar-01 entry

[![Competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/635-DESJ/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![Reward](https://make.fun/badge/token-radar-01/635-DESJ/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A radar that ranks pre-token protocols by what their launch would be worth, built from the
sealed DefiLlama snapshot (2026-11-14, 758 protocols). Model `radar-2`.

## What it ranks

- **198 rows**: all 40 watchlist slugs, plus every other pre-token protocol that passes the
  same test (no token on record, not a wrapped / staked / bridged / exchange product).
  138 of them sit below the $50M watchlist floor; 20 sit above the floor but outside the
  house watchlist and are ranked by the same rule.
- **Set aside, not ranked**: 24 live-token protocols (shown with their market caps) and
  16 protocols that record a token the market values at $0 (dead).

## The model (fitted on the snapshot at build time, not hand-tuned)

- **Value curve**: `log(market cap) = 9.1133 + 0.3940 x log(TVL)`, least squares on the 92
  live-token protocols that are not wrapped-like and worth something. R2 0.104 — TVL
  explains little of a token's market cap, and the dashboard says so. Leave-one-out
  median error x3.34, so every implied value is shown with that error band.
- **Growth and age are small priors, not fitted terms**: among live tokens, 7-day growth
  explains almost nothing of market-cap/TVL (R2 0.017) and neither does age (R2 0.014).
  Growth weight 0.25, maturity 0.70–1.00. Age's real signal is in the launch odds.
- **Launch odds**: the share of comparable protocols that already has a token, by age
  bucket x category family (26% under 180 days to 86% past 1,100 days). Leave-one-out
  Brier 0.198 against a 0.247 base rate. Expected value = implied value x launch odds.
  The board ranks by implied value; expected value is shown beside it.
- **Category multipliers: tested and dropped.** Adding shrunk category residuals made the
  leave-one-out error worse (x3.48 vs x3.34), so no category gets a multiplier.
- **Farm plans**: six concrete steps per protocol with a cost and a time, farmed on the
  protocol's cheapest listed chain (gas prices are stated assumptions, not snapshot
  figures). Verdict FARM / THIN / SKIP from the whole gas bill against the capital:
  under 5% / under 15% / the rest. 125 FARM, 46 THIN, 27 SKIP.

Top of the board: Steakhouse Financial ($40.5M implied, $12.1M–$135.6M band, 36% odds),
Sentora Curator ($39.6M), Gauntlet ($33.2M), Veda ($32.6M), USDD ($28.2M).

## Build it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Node 22.18+ (24 works), standard library only, no install. Writes `board.json`,
`data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output directory.
`board.json`, `data.js` and `dossier.json` at this repo's root are the artifacts of the
last build, kept as evidence; the scorer regenerates them from `main.ts`.

## Check it

```sh
node <unpacked kit>/cli/makefun.mjs check --kit <kit> --repo . --worktree
```

Local result 2026-11-28: 4 passed (competition_open, snapshot, license_osi, entrypoint);
the only failure is `transcripts_present`, which needs the transcript bundle (below).
All seven sealed-scorer gate checks were verified independently against the built
output: dashboard_files, board_file, sorted_by_value, coverage, farm_steps,
screenshots, dossier_matches (byte-for-byte rebuild).

## Files

- `main.ts` — entrypoint (Node 22, stdlib only)
- `lib/model.ts` — the model: curve fit, odds cohorts, farm plans, board builder
- `vendor/makefun-board.ts` — make.fun's dossier library, copied byte-for-byte
- `dashboard/index.html`, `dashboard/app.css`, `dashboard/app.js` — the static page
  (3 files, 35,941 bytes total; the judge reads all of it, nothing is cut)
- `screenshots/1-board.png` — the board; `2-detail.png` — rank 1 detail view;
  `3-filtered.png` — the Lending filter (1440x900 each, 138–196 KB)
- `LICENSE` — MIT

## What the user still has to do (nothing here is submitted)

1. **Create a Solana wallet himself** (for example with `solana-keygen` or a wallet app)
   and keep the private key / seed phrase to himself — never send it to anyone, including
   the assistant. The wallet is the make.fun account and the payout address.
2. **Create a public GitHub repository** under his own account (after 2026-11-14, which
   it is), commit this work under his own identity, and push it. Or enter a source
   bundle instead (`makefun init --license MIT --keypair <wallet>` anchors the first
   commit). If his make.fun account has no GitHub login linked, commit
   `.makefun/owner.json` containing `{"wallet": "<his wallet address>"}`.
3. **Bundle the transcripts** (from the top-level agent, after the build agent's run
   has finished, so its usage rows are written): copy the usage rows out of muse.db
   for the parent and subagent sessions, then run
   `makefun bundle --repo . --out transcripts.tar.gz --muse-usage <file> --mcp none`
   with the agent facts declared (`--provider meta --model muse-spark-1.3 --effort ...`
   and the harness name/version). The bundle dry-run already finds both sessions.
4. **Submit** with his wallet before the deadline: **2026-12-14 18:00 Beijing time**
   (`makefun submit --competition token-radar-01 --repo-url <url> --commit <sha>`),
   then claim within the claim window, confirming himself that he is not a US tax
   resident (US persons file a W-9 instead).
5. **Winning is not guaranteed.** The leaderboard already has 33+ entries, some with
   fitted models and held-out validation. This entry is competitive on those terms, but
   the judge decides.

No account was registered, no wallet was connected, nothing was submitted, no money
was spent, and nobody was contacted while building this entry.
