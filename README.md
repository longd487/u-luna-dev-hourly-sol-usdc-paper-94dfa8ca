# Hourly SOL/USDC Paper Trading Bot

[![make.fun](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca/longd487/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca/longd487/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca)

Entry: https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-94dfa8ca

Deterministic long-only hourly paper-trading bot for the solana-bars-1h replay:
cross-sectional 12h momentum ranked by volatility-adjusted score, EMA(6/18) trend
filter, at most 4 positions at the 25% weight cap, exits on trend break, volatility
trailing stop, hard stop, or take-profit. No lookahead; decisions use closes up to
the current bar and fill at the next open. Guardrails targeted: at least 8 trades
and maximum drawdown at most 25%.

<sub>Entered on make.fun — hourly SOL/USDC paper trading challenge.</sub>
