# Token Radar — make.fun token-radar-01 entry

[![Competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/635-DESJ/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![Reward](https://make.fun/badge/token-radar-01/635-DESJ/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

Token Radar estimates conditional market capitalization from the sealed DefiLlama snapshot of November 14, 2026. Open `dashboard/index.html` to explore the offline board.

## Coverage

All 40 official watchlist entries are included. Additional candidates have no recorded token identifier, symbol or market cap and pass product and category filters. The 196 ranked records include 138 below the $50M watchlist floor. The searchable token view displays all 234 eligible records ordered by reported market cap. Sixteen snapshot records report a non-positive cap.

## Reading the board

The TVL curve is fitted on 92 positive-cap peers. Bounded seven-day growth and maturity adjustments produce the final estimate. In leave-one-out tests on current peer caps, the median absolute log error corresponds to a factor of 3.12 for the full formula and 3.27 for the TVL curve alone. The displayed range scales the estimate by the full-model factor. Launch-day performance is unknown.

Peer token share measures how many protocols in a comparable cohort already have a recorded token. The peer-weighted cap multiplies this descriptive share by the implied cap. The board ranks by implied cap. For compatibility, the machine-readable fields retain their original names, `launch_odds` and `expected_value_usd`.

Each participation plan describes a scenario to check against the project's own documentation. The gas band compares estimated transaction fees with scenario capital. Eligibility, asset support, actual fees and exit terms need confirmation.

## Reproduce

Use Node 22.18 or later and the competition kit's sealed input directory.

```sh
node main.ts --input /path/to/kit/input --output out
```

Open `out/dashboard/index.html`. The build writes the board, dashboard data, screenshots and judging dossier. Session records are provided separately to the competition when submitting.

## Validation and participation costs

The dated-cohort check partitions eligible peers by the date tracking began. The oldest two thirds of dated records train the curve, with ties at the cutoff assigned to the newer group. The dashboard reports typical factor errors for the final estimate, the unadjusted TVL curve and the median training cap. All features and cap labels come from the sealed snapshot. This check measures transfer across cohorts and does not measure future returns.

The break-even column includes assumed gas, time at $15 per hour, 5% annual opportunity cost and any principal assumed spent on payment or insurance activity. Route documentation supports the activity only. Unknown payouts have no quoted market value. Additional charges, principal losses and access restrictions require a fresh quote.