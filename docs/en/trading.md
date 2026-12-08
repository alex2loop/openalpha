# Trading

One page for the whole trading side: where a number comes from, how a suggestion is built from it, how your book is worked out from the ledger, and the one path that reaches an exchange.

If you read only one section, read [The book](#the-book). Sizing, drift, open risk and the track record are all calculated from your ledger rows, not stored separately. One wrong row throws off everything else.

---

**Contents**

- [Market data and suggestions](#market-data-and-suggestions)
- [The book](#the-book)
- [Orders](#orders)

## Market data and suggestions

OpenAlpha gathers the data, runs the numbers, argues both sides and hands you a call. Then it stops.

**It only suggests by default, and it has exactly one way to place an order.** `/trade` and the `order_place` tool place spot orders on a registered venue. Every order:

- needs your approval and stays within the caps;
- goes to exactly one venue - if more than one could fill it, the order is refused, not guessed;
- is recorded in the ledger once filled.

An approved entry may leave **one** resting take-profit/stop-loss at the exchange. Nothing else can submit an order. If no venue has trading credentials, `order_place` is not registered and `/trade` only tells you which keys to set.

### What ships

The **market id** and the **portfolio segment** are two names for the same thing today: every market's segment equals its id. Commands take the market id.

| Market | Region | Asset class | Segment | Currency | Sets its region's trading day |
|---|---|---|---|---|---|
| `gold` | `global` | gold | `gold` | USD | yes |
| `gold-vn` | `vn` | gold | `gold-vn` | VND | no |
| `equity-us` | `us` | equity | `equity-us` | USD | yes |
| `equity-vn` | `vn` | equity | `equity-vn` | VND | yes |
| `crypto` | `global` | crypto | `crypto` | USDT | no |

Two markets share region `vn`, so one of them has to define "a Vietnamese trading day". The brief's schedule and every cross-market as-of date rely on it. Equity does that for `vn`, world gold does it for `global`, and crypto never closes. Startup refuses to run if a region has no such market or two.

### US stocks

Set `[locale] region = "us"` and `currency = "USD"`, or pick the United States when `onboard` asks which market you mainly trade, and start from a fresh data directory: the book's currency is fixed once the first profile is saved. The home market then screens, scores, debates and sizes US stocks and ETFs. `onboard` writes only the region and currency; Coinbase leads crypto quotes only when the venue table names it, as [`config.minimal.us.toml`](../../config.minimal.us.toml) does (see "Crypto through Coinbase" below).

Moving an existing book's home to the US keeps the profile you saved, so US stocks stay switched off until you turn them on. `/profile` and the morning brief both say so, and `/profile enable equity-us` turns them on. Nothing is switched on for you, because turning a segment on re-splits your targets.

- **Where the book sits.** US shares are held at the built-in `us-broker` venue, with no fees, and you record your fills by hand: `/record buy us-broker equity-us:AAPL 10 214.13 USD`. To use your own broker's name and fees, add `[trading.venues.<name>]` with `default_for = ["equity-us"]` and its `fees`.
- **Same-day sells.** A US sale settles cash in one business day, but a cash account may sell shares it bought the same day, so a buy and a sale on one day both book.
- **The board.** The screen ranks the 500 largest US companies by market value, plus the funds on the fund board (`/screen equity-us etf`); it does not carry an S&P 500 list. Only shares are ranked: a company's warrants, rights, notes, bonds, units and preferred shares, which the listing prices at the parent's market value, are left off, while ADRs, partnership units and class shares stay. A stock you hold that slips just past rank 500 (within rank 550) stays on the board itself. Anything you hold or watch is refreshed every day wherever it ranks, funds included: its prices, market value and filings are kept, and a stock's value and quality are ranked against the board. Any other listed ticker still answers `/price` and `/suggest`, read on demand, but without a market value it is scored with lower conviction and says so. The Nasdaq Composite shares its ticker with a New York-listed stock; the index wins, so write `/price equity-us:COMP` for the index.
- **Sector strength.** `market_sector_strength` and the office page's sector block group the board by Nasdaq's sector and rank each against SPY over 20 and 60 sessions. The US publishes no foreign flow, so a US sector carries none.
- **Funds are reviewed, not stopped.** A fund's level is a place to look again, not a stop to arm. A leveraged or inverse fund resets every day and drifts from its index, so a buy is refused; if you already hold one, you still get a real stop.
- **Scoring without SEC.** Momentum and volatility read prices alone. Value and quality come from SEC accounts, which need a contact email in `SEC_CONTACT_EMAIL` (set by `onboard` or `key set SEC_CONTACT_EMAIL`). Without it value and quality read as unavailable, `/refresh` says the financial reports have no source set up, the board says its coverage is partial, and names still rate on the other half. Quality is the mean of two ranks: gross profit over assets against the whole board, and return on equity against the name's own listing sector, so a bank's leverage does not read as quality. Banks and most filers tag no gross profit, so for them quality is the return-on-equity rank alone. A foreign company (ASML, Toyota, TD Bank) files under international standards or in its home currency, so its accounts are read from its own filings and converted to dollars at today's rate. The few with no machine-readable filing rate on prices alone.
- **Recently filed.** Earnings releases (8-K item 2.02), open-market insider purchases (Form 4) and five 8-K items worth a read (bankruptcy 1.03, a material impairment 2.06, a listing notice 3.01, a change of auditor 4.01, non-reliance on past financials 4.02) from the last 90 days reach the debate under their own heading, apart from the dated events ahead.
- **Flagged filings.** Any answer on a name with one of those five items in the last 90 days carries a caution naming the filing and its day: read it before acting. Bankruptcy and non-reliance also hold a buy: the call becomes a hold, with the reason that a filing questions the company's solvency or the reliability of its accounts. Selling stays open, and nothing is sold because of a filing. A listing notice only informs, since item 3.01 also covers a voluntary move between exchanges. Without `SEC_CONTACT_EMAIL` no filing is read, so nothing is flagged or held.
- **Earnings ahead.** Any answer on a name that reports within the next ten sessions, a buy, a hold on a name you own or a sale, carries a caution: the price can gap sharply overnight on the report, past any stop. It changes nothing else: conviction, size and the call stand, because a report date says nothing about direction and every company has one each quarter. `/price` also lists the report date, with its timing and EPS forecast, among the coming events. The dates come from Nasdaq's calendar, which fills about five weeks ahead and covers the weeks it has been filled for; a failed read says so instead of reading as no report.
- **Breadth and distribution days.** `/overview equity-us` and the US brief state how many of the board's names close above their own 50-session and 200-session average, each out of the names with that many sessions behind them, and how far SPY sits from its 50-session average and which way that average is moving. They also count distribution days on SPY and QQQ: sessions among the last 25 that closed down at least 0.2% on more volume than the session before, each dropping out once the fund closes 5% above that day's close. The board is the 500 largest shares, not the S&P 500, so its share can sit several points off an S&P 500 breadth chart. A name whose newest price is not the session's sits out. Stored prices are adjusted for splits only, so an ex-dividend drop past 0.2% on higher volume can count as a distribution day. Over the year of prices stored, none of the 75 sessions that qualified on QQQ was an ex-dividend day; no source here carries SPY's ex-dividend dates, so its count is bounded rather than checked the same way (at most four sessions a year can be one).
- **Crypto through Coinbase.** For a US operator, `[trading.venues.coinbase] default_for = ["crypto"]` leads the crypto quote with Coinbase. Coinbase quotes dollars and the book is in USDT, so every price is divided by USDT's own dollar price; on 2026-10-20 that was 0.99883, and the converted BTC price sat 0.009% from Binance's. If a coin's symbol is also a US listing (SOL, LINK), `/price` and `/suggest` read the coin when you hold or watch only the coin, and otherwise the stock; either way they say the other exists, and `crypto:SOL` or `equity-us:SOL` reads the side you name. `/record` and `/update` never guess: a symbol both markets list needs its market or a venue that holds only one of them.
- **The brief.** The morning brief for a US home is sent at 08:15 New York time by default. It reads the US block (with its breadth and distribution-day lines), the crypto block, your book and your suggestions, plus a "Filings, earnings and ex-dividend dates" list under the US block: the earnings releases, insider purchases and flagged 8-K items of the last five sessions, and in the next ten the ex-dividend dates and the earnings reports (before the open or after the close, with the analysts' EPS forecast), for the names you hold or watch. The list is capped, but a flagged 8-K item is never cut: it keeps its row and the rest fill what is left, nearest to today first. A name you hold that filed one of the flagged 8-K items in that window also gets a line under next steps, to read the filing before the next session. Without `SEC_CONTACT_EMAIL` the filings part is off, and the list says so in one line, with how to turn it on, instead of staying quietly empty; the earnings dates need no key. Its market story reads the board's breadth and the SPY and QQQ distribution days (see below).

### Data sources

Every source is registered by default. There is nothing to enable and no host to point at: endpoints are fixed in code. What a source cannot cover comes back as an *unavailable* result that names the source.

A fixed route table decides which source serves a scope, and in what order. Health only **demotes**: a source whose newest answer failed, or whose circuit breaker is open, drops behind the healthy ones. Nothing is promoted for having answered recently. See [Data sources](data-sources.md).

| Source | Provides | Needs a key |
|---|---|---|
| `yahoo` | gold quotes and bars, fiat FX | no |
| `rss` | news feeds, by region or as the fallback for any scope | no |
| `google-news` | crypto and US-stock headlines, ahead of `rss` | no |
| `okx` | crypto quotes, second behind `binance`; the `crypto` default venue goes first | no |
| `binance` `binance-futures` `alternative-me` | crypto quotes and bars; funding, open interest (with its change) and long/short ratio; sentiment | no |
| `bybit` | crypto bars for names `binance` spot does not list | no |
| `mexc` | crypto bars and quotes for names neither `binance` nor `bybit` list | no |
| `coingecko` | last fallback for the crypto board; the only source that looks up one symbol past every board; the rate a settlement coin trades at against a fiat; the dong's FX history as USDT's price in dong, behind `yahoo` | `COINGECKO_API_KEY` (optional) |
| `vndirect` | VN instruments, bars, fundamentals, events, flows, foreign room, street recommendations, VN macro, daily commodity prices, VN news | no |
| `vndirect-index` | levels for the indices the daemon reads: the daily history, ahead of `vietcap-chart` and `entrade`; kept apart from `vndirect` so an index outage does not pause the share bars | no |
| `vndirect-mkw` | what each VN stock added to an index this session; the broker's market-watch host, read only when the Market tab asks | no |
| `entrade` | VN quotes and bars; behind `vietcap-chart` for a quote on a level, behind `vndirect-index` for index bars (it charts only the four headline indices) | no |
| `vietcap` | VN index basket membership (`vn30`, `vn100`) and per-name trade sides | no |
| `vps-board` | VN index basket membership, behind `vietcap`; it answers only when its VN30 names all sit inside its VN100 list | no |
| `kbsec` | VN per-name trade sides, ahead of `vietcap` | no |
| `hsx` `ssi` | names under exchange supervision, merged across the HOSE listing service and a broker board that also carries HNX | no |
| `vietcap-board` | the live VN board in one read: session quotes and foreign room, behind `vndirect` for both | no |
| `vietcap-chart` | levels for every HOSE index: the daily series the ETF benchmarks are scored against, and the intraday one behind the live index price | no |
| `vps` | levels for the ETF benchmark indices only it and `vietcap-chart` carry; behind `vietcap-chart`, whose turnover includes the put-through leg this feed omits | no |
| `cafef` | VN proprietary-desk flows, for sessions `vndirect` has not published | no |
| `cafef-statements` | a VN quarter's cash flow, for the newest quarter `vietcap-statements` has filed without one | no |
| `giavang` `pnj` | VN domestic gold boards, merged in that order | no |
| `sbv` | VN policy rates (refinancing, rediscount) and interbank averages, from the State Bank's rate page | no |
| `nso` | the statistics office's monthly socio-economic reports, read by the `trading.macro-extract` job | no |
| `fred-csv` | monthly commodity series no daily feed carries (coal, rice, pork, steel), behind `vndirect` | no |
| `vietcap-statements` | VN financial statements: full years plus discrete quarters (below) | no |
| `treasury` `bls` `fred` | US macro series, merged rather than failed over | `fred` needs `FRED_API_KEY`; `bls` takes an optional `BLS_API_KEY` |
| `nasdaq` | US listings, market caps, quotes, split-adjusted daily history and dividends; ex-dividend dates cover Nasdaq-listed names only | no |
| `nasdaq-earnings` | dates ahead on which a US company reports earnings, with before-the-open or after-the-close timing and the analysts' EPS forecast; three weeks out | no |
| `sec-data` | US annual accounts, earnings releases, flagged 8-K items and insider purchases; it reads the ticker map and insider filings from SEC's second host, `sec` | `SEC_CONTACT_EMAIL`: not a key but a contact email, which SEC asks every reader to send |
| `coinpaprika` | the ranked crypto board and seven-day change, keyless, one request; first fallback behind `coinmarketcap`; it measures 24-hour volume lower, so `/screen crypto` says when the ranking came from it or any other fallback | no |
| `coinmarketcap` `coinlore` | the ranked crypto board the screen picks its universe from, keyless, one request; `coinlore` sits third | no |
| `coinbase` | the USD price of a settlement coin, from a venue that trades the pair; also crypto prices and daily bars converted to USDT, the last provider a US operator can always reach | no |
| `er-api` | fiat FX, behind `yahoo` | no |
| `vietcombank` | the dong's FX history, behind `yahoo` and `coingecko`: the midpoint of the bank's transfer buy and sell rates, a weekday at a time | no |
| `cftc` | gold futures positioning: the weekly Commitments of Traders report | no |

One kind is defined but **unrouted**: crypto spot-ETF net flows. No provider has been verified against a live response, so the `etf-flows` section of `/overview crypto` reports `unavailable` instead of failing.

**The VN scraping sources and the gold boards are fragile**, and being on by default does not change that:

- `vndirect`, `vndirect-index`, `vndirect-mkw`, `entrade`, `vietcap` and `vps-board` read undocumented internal broker endpoints with no SLA.
- `vietcombank` reads the bank's own website feed.
- `cafef` reads a consumer site's own AJAX handler and publishes rows whose value and volume contradict each other; those rows are dropped, not filed.
- `pnj` reads a storefront's own endpoint.
- `giavang` is a community API run by one operator.

They are registered anyway: when one cannot answer, you get an *unavailable* that names it, which beats a VN install that silently covers nothing.

CFTC positioning is **weekly and lagged**, and the report says so. It carries the date of the Tuesday the positions were held and is published the Friday after. A figure dated last Tuesday is the report being honest about its lag, not a stale read.

Macro is the only kind that **merges** instead of failing over: no provider publishes every series, and where two publish the same one, route order decides which wins. The keyless `treasury`/`bls` pair goes first, so an install without keys still reads US macro.

The macro composite renormalizes when published: a series with no reading today does not vote. Each
driver publishes its share of the vote actually cast, and its contribution is measured against the
score it moved.

- Published weights sum to one, and contributions sum to the score.
- Partial data shows up in `coverage` and the missing list.
- When the read sits one lost series above the coverage floor, a note says the next outage would turn
  the market state defensive. A read already defensive carries no such note.
- A driver names its unit: rate series are percentages, while the dollar index (Jan-2006 = 100) and
  the VIX are levels and print without a percent sign.

This holds for what you see, not only what is stored. Shares printed under their whole are rounded together so the column adds up on screen. The same goes for a suggestion's factor contributions under its composite and for the profile's segment targets (renormalized to one). Only rows that print a share take part.

**A source that needs a key and has none is not registered**, so its kind falls through to the next source. At startup one `trading.source.skipped` warning names each skipped source and the variable it wanted. Running without keys is a supported, degraded mode, never fatal.

Credentials come from environment variables and never appear in config. Variable names, the `OPENALPHA_` prefix and `[trading.sources]` renaming are in [Data sources](data-sources.md#routing).

#### VN financial statements: audited years, then the newest quarters

`vietcap-statements` returns a name's full-year reports and discrete quarters together. Years that have cleared their audit window print one line each, oldest first.

When quarters run past the newest audited year, the four newest quarters published by the board day print as one more line, marked unaudited:

- flows (revenue, profit, cash flow, capex, dividends) are summed;
- balances are read at the last quarter's close;
- a flow missing from any of the four is left out, never read off fewer quarters.

A window that ends inside the newest audited year, or on its fourth quarter, restates the audit and prints nothing. The debate is told to weigh this line below an audit.

Beyond the audited years, OpenAlpha also shows the 5 newest quarters, each against the same quarter a year earlier, so you can see whether the business is improving or fading right now. Quarters are unaudited, so they are a reading, not a final figure.

A new quarter reaches the analysis as soon as its results are out, without waiting for the cash flow statement, which often lands a few days later:

- The missing part comes from `cafef-statements`, only when its figures match the quarters already on file. That quarter's line then says "worked out from the backup source for now".
- Until then, its cash figures stay blank, never zero.

A suggestion tells you when the newest quarter still lacks its cash flow, or when a quarter is past its deadline and not in yet. In the second case, check the company's own filing too.

Accounts are refetched every 30 days, and more often in reporting season: every two days while a new quarter is awaited, and after every session while it is in but still missing its cash flow. Reporting season is 15 to 70 days after quarter end, the span in which 25 large names filed their 2025-26 quarters (Q1 and Q3 in 15-35 days, the reviewed half-year in 30-66). A name on a non-calendar fiscal year is read on calendar quarters, so it is only asked a few extra times.

#### Timeouts, retries and caching

Every source gets the same timeouts, retries, response-size cap, caching and circuit breaker, so no source drifts on its own.

A **quote read** - behind `/price`, the watchlist pulse and every alert tick - has a tight deadline and a single attempt. A dead primary costs one short wait before the next source takes over, rather than backed-off retries while you wait at a prompt. Bulk reads keep the defaults. Numbers are in [Data sources](data-sources.md).

#### A live quote carries the session so far

Some sources publish an intraday series. A quote from one of them brings the session's **high, low and accumulated volume** along with the price, plus the time that window opened. A price on its own cannot tell you whether it sits at the high or the low, and three things need to know:

- alerts compare thresholds against the extremes, not the last print;
- `/price` shows the day's range beside the number;
- the standing check asks whether a stored suggestion's levels still pay their own risk.

A settled read has no range, and neither does a source without an intraday series. Nothing guesses a range from one close.

The **volume line** on `/price` and the ticker card is a settled read, not a live one. It compares the last settled session's volume with the average of the 20 sessions before it, because a live volume is a part-day total and would always read low against full days. A halted name, a short history and a market with no daily series (VN gold) print none.

Crypto headline rows are measured against the settled close from their own daily series, the close `/price` prints. A headline row shows the live price, that move and the time of the reading, not the close itself. They are not measured against a rolling 24-hour window you never see on screen, and a row whose close could not be read shows no move at all.

The summaries beside those rows come from the market-cap board, and every source publishes that board over a rolling 24 hours. So the mover list and the traded-value ranking are titled by that window, not by a session. The taker-buy share is the exception: it belongs to a settled session, and it names that session. The mover list leaves out coins under a market-cap floor of 250 million USD, because a small coin can top a thin day's list without saying anything about the market; the count of names that rose and fell below keeps every liquid name.

The market-size line also counts how many liquid names rose and fell over that same rolling day. For a market with no sessions, that is the only breadth reading there is. So a morning brief at 07:00 in Vietnam shows you whether the Asian hours moved the whole board, not only the two headline names.

Say a name you hold or watch traded at least 2% above the settled close, then fell back to it or below. Its row is headed *opened up, then gave it all back*. Nothing else on the row changes.

#### The pulse reads live, twelve names at a time

`/watchlist` and the `cross-asset-pulse` brief section read live quotes the same way: at most **twelve** instruments, fetched **four at a time**.

- `/watchlist` quotes the names you follow.
- The pulse adds every name you hold, with duplicates removed.

The cap keeps cost and waiting time down; it is not a ranking. A longer list is cut and says so with `market-data.universe-truncated`, so you know why a name is missing.

Each row asks for a live quote. A market that is not in session answers with its stored close, so the same request gives a correct answer at 10am and at midnight.

If a name's quote is unsupported, unavailable or not a real number, you get a caveat naming it, never a row showing zero. A made-up price on a pulse line would look exactly like a real one.

#### A screen is ranked on settled evidence

A board pulled at 11am shows live prices, but it is ranked on data up to yesterday's close. Two dates appear:

- the board's date is the market calendar's day at the moment of the run;
- the "evidence through" date is the last settled day the ranking really covers, because today's unfinished bar is left out.

A market that never closes (crypto, on a UTC calendar) dates its board by the UTC day, not your local day, and its settled day is always yesterday in UTC. For example, a screen at 09:44 UTC on 2026-09-09 (16:44 ICT) reads `asOf 2026-09-09`, with evidence through `2026-09-08`. Between 00:00 and 06:59 ICT your local date is already one day ahead of the UTC date.

The result carries `market-data.evidence-settled-only`. It means the price history runs to the last settled close, while readings the market publishes all the time are current. It names no session: the board already states its own, and repeating it would put two dates on one message.

Why not rank on today's partial session? Because names would jump up and down the board all morning on volume that has not finished coming in.

#### A session settles when its data does, not when its bell rings

A board stops trading at its close, then publishes the closing auction a few minutes later. In between, the source answers with a session that looks complete but is missing its last print. When we measured this on HOSE, 18 of the 25 busiest names had a wrong close and the market's traded value came out 10% short.

So a day counts as settled only after the close **plus the auction lag** has passed. Nothing is stored for that day before then, and the scheduler times itself from the same moment. One rule decides both what may be stored and what may be shown.

**Declared closes.** A board with a closing auction has a real close. HOSE fixes its closing price at 14:45, and the lag after that covers the 14:45-15:00 put-through window plus the time the source takes to publish.

A dealer board, such as a gold shop's, fixes nothing: it keeps revising prices until it stops. So its close is an estimate of when the revisions end. `gold-vn` uses 17:30 because SJC was measured still revising at 17:15. If a measurement shows an estimate is wrong, the estimate moves; a fixed exchange close does not.

**The domestic gold premium** is why every market shares this rule. The premium compares a vendor's fixed board with world gold, which keeps moving. A reading taken between the shop's close and its settle gives a different gap than one taken after, and the series keeps whichever arrived first.

A day already on file is reported as current, not as an update; `force` is what works it out again. Without this rule, the stored premium would stay stuck at the day's first reading while every screen computed a newer one.

The live pass writes only settled sessions. A backfill pass then fills the other missing days in the percentile window from dated gold boards. Each one is priced against the newest world close and FX rate that fall within their allowed lag.

- A day whose world close or FX rate never arrived is reported as missing, never skipped quietly.
- A day on which the shop published nothing is not counted as missing. It can never arrive, and counting it would make every pass look short.
- A vendor that stops publishing altogether is caught by the percentile's own coverage floor.

**Stored refresh stamps.** Each refresh attempt is stamped with the day it covers, and the next run reuses that stamp instead of fetching again. Picture a pass that ran inside the settle gap: it would stamp a day that was still forming, and every later run would treat that stamp as current.

That mistake would not fix itself. The data kind would stay stuck on the unfinished tape until the refresh window moved past it, which over a weekend means three days. So a stamp counts as current only if the day was already final when the pass recorded it. Age is checked only after that.

**Live prices.** A market drops its live quote in two cases: the quote's session is no newer than the settled close, or the quote is older than a closing print or a quiet market can explain. The market makes that call, not the source, in the same way `gold-vn` already checks how old its board is. How a reading is judged is in [Data sources](data-sources.md).

This catches three problems that all arrive looking perfectly normal:

- A venue that halts a pair keeps serving its last trade forever. Levels built on it would set an entry on a market that is no longer trading.
- After a session settles, every later request gets back the close it already holds. A screen would print that as the price the market is making right now. On HOSE that covers every request from 15:15 to the next open, about three quarters of the day.
- A feed that stops updating keeps answering with a bar from hours ago that carries today's date. `/price`, `/overview` and `/market` could each print a different old index bar, all showing a rise on a day the index actually fell.

In each case you get the settled close instead, with its correct date. A live quote is kept only as a last resort, for a name the store cannot price at all. Your book is valued on whatever price it can get, and only the freshness stamp may be missing. Crypto and VN equities work this way, so a closed market still prints a price instead of refusing.

If a quote is refused while the board is open, you are told. A closed market needs no explanation. But a name that has not printed while its board is trading is a halted ticker, and that is something you can act on. It carries `market-data.quote-not-live` with the ticker named.

#### The screen marks an excluded name, and never hides one

A name you excluded still gets ranked and still prints, with `on your exclusion list` on its row. Hiding it would quietly shrink the board without telling you. The real block happens elsewhere: in the `profile-exclusion` stage of the suggestion pipeline and in the rebalance candidate list.

Your profile does not shape the board itself. The universe, ranking, scores and factors are the same whatever your profile says, so the board carries no profile stamp. A policy header there would suggest a filter that never ran.

If your profile cannot be read, the board drops its marks but keeps every row, and says so with `profile.exclusions-unavailable`. That is how you tell "nothing here is excluded" apart from "we could not check".

#### Unavailable is an answer

Every source call returns one of two things:

- data, with where it came from and any caveats; or
- *unavailable*, with a reason (`unconfigured`, `unsupported`, `stale` or `failed`), the sources that were tried, and caveats.

Nothing invents a number to fill a gap, and nothing breaks because a free source did not cover a name.

Freshness (`live` or `cached`) is marked on each source row, never as one overall label. A result built from four sources has no single answer to "is this fresh?".

A block dated to one session reads every figure in it at that session, or drops the figures it cannot. Take VN breadth:

- it counts each name at the settled session;
- the index source publishes its settled bar hours after the shares get theirs, so when the index series stops short, the index-trend figures are held back and the block names the session that series actually reached;
- a heading whose window is missing prints the heading alone.

That session dates the block, never the newest day any figure in it reports. The two differ every morning until the refresh lands: the index source already shows today, while the stored price history still ends yesterday. Dating by the later day would put one session's breadth, turnover, flows, leaders, movers and boards under the next session's date. It would also hide the note that today's turnover and foreign flow are not measured yet.

Each price row carries its own `closedOn` date. The agent tool groups the same roll-ups under `settledSession`.

### The suggestion pipeline

Five stages, in order: **detect, factors, debate, stages, persist**.

- A **blocked stage forces a hold.** A suggestion cannot route around a failed check.
- **Confidence only moves down.** The debate may lower it; nothing raises it.
- Every suggestion records its strategy version and calculation versions, including the skill versions. Editing a skill splits the recorded populations exactly as editing a strategy does.
- Every stored debate lists the chat models that answered its roles, so a model swap splits the track record too.
- A change to a market's strategy policy also starts a separate record.

A run ends in one of four ways:

| Result | Meaning |
|---|---|
| `completed` | You get the suggestion. It is marked `reused` when the same name was already suggested today on the latest stored close, or an earlier buy still stands. A reused call is never re-run because the book moved: a trade on the name itself adds `suggestion.position-changed`, and any other change to the book adds `suggestion.book-changed` to a call decided on the book's weights and cash (a buy, a sale under the plan's own reasons, a hold sized against NAV and cash). `force` works it out again. |
| `unsupported` | No market claims the ticker, or two do and you must say which. |
| `cooldown` | The name was suggested too recently. Shows the day it becomes eligible again. |
| `error` | The run passed every stage guard, then failed to record (most likely storage). Rerunning is safe. |

An `error` is not a hold. A hold means "evaluated and rejected" and is a real answer with the reason codes that produced it. An error means the evaluation was never recorded.

A suggestion that carries a thesis or a debate opens, wherever you read it (`/suggest`, a chat app, the office page's call card and its Why? dialog), with one line saying it is AI-generated and is not investment advice. The line is added when the answer is shown: it is never stored with the call, and no model reads it. Where the screen already shows it for the whole session (the terminal chat's banner, the office page's chat panel), a `/suggest` answer does not repeat it.

#### Debate depth

Two modes, set by `[trading.suggestions] debate_mode` and overridable per request (`/suggest FPT lean`, or `mode` on the MCP `suggestion_run`):

- **`full`** (default) runs `bull-researcher`, `bear-researcher`, `portfolio-manager`, `trader`, `risk-analyst` and `claim-verifier`.
- **`lean`** runs `market-analyst` and `claim-verifier`.

Each role gets its own budget slice. If a role halts or uses up its slice, the whole run falls back to a hold rather than a partial debate.

A role is asked at most twice. If an answer fails its schema, it is re-asked with what failed (`trading.debate_role_repaired`). If the provider chain could not place the run at all, it is re-asked unchanged (`trading.debate_role_retried`), since the chain waits out its cooldown first.

Depth is chosen once, first match wins:

1. A mode you typed stands.
2. `force` means full.
3. A draft the book has already decided (`no-rebalance-needed`, `evidence-sold`, `sale-below-board-lot`, `increase-unfunded`, `segment-off`, `segment-target-zero`, `reference-only`, `factors-bearish`, `factors-neutral`, `factors-contested`) runs lean, since the debate can only lower and cannot change it. The report says whether the scores (the three `factors-*` reasons) or the portfolio settled it, and names `/suggest <ticker> full` for the whole argument.
4. Anything else uses the configured mode.

A row the book holds is also exempt from the depth ratchet on reuse. Otherwise the lean default would re-run it daily against a full config. A typed `full` is the exception: it re-runs past that lean row and replaces it, so asking for the argument never hands back the short one.

#### Checks on what the debate says

**A refuted claim holds a call only when the call rests on the debate.**

- A claim the evidence contradicts, arguing for the proposed action, turns a buy or an evidence sale
  into a hold.
- A sale under one of the plan's own reasons (`over-target`, `weak-signal`, `over-cap`) never rested on
  the debate's case. So there the refuted claim is named and lowers conviction instead.
- On an `over-cap` sale, the roles are told which cap was passed (per-name, fund or sector), measured on
  the whole book. That way the room left under another cap does not read as proof that none was
  passed.

**A figure the evidence never printed is named, not judged.** After verification, every number in the material claims is compared by value with the numbers in the evidence. Units (`tỷ`, `bn`, `%` and the rest) are converted, a decimal comma and a decimal point both read, and a figure matches within half its last printed digit, so a rounded restatement still counts. Bare small counts and years are ignored.

Any figure left over raises `suggestion.figure-unmatched` as an information caveat. It never changes a verdict. A sum or gap the analyst worked out matches nothing, and a free-text claim names no metric or period to check against, so which figure belongs to which line stays the verifier's call.

**Headlines are read before anyone argues from them.** One request to the `decisions` model tier asks two questions per headline: what it is about (this instrument, its sector, the market, or nothing here) and whether it reports a conflict, sanctions or a state emergency. The read is told the company's name and sector, so a short ticker is not mistaken for another business.

- Confident answer: the headline moves between the instrument's own coverage and the market background, or is dropped.
- Unsure: the feed's grouping stays.
- Two or more distinct risk stories raise `market.risk-event-headlines`.
- Read unavailable: the run says `suggestion.headlines-unread`, keeps the feed grouping and uses a keyword table for the risk warning.

When a news, coverage or calendar feed is down, the analysis is told so and never reads the silence as calm.

None of this changes confidence, levels or size. The reads go to the `[[model_tiers.decisions]]` chain; with no `decisions` tier configured, they are off.

#### Selling a held name

`reduce` carries a reason. Three come from the plan: `over-target` trims a weight back to target, `weak-signal` exits a name whose composite fell below the hold line (never a fund, which tracks an index rather than a company), and `over-cap` sells a name back to a cap it ran past, so `/suggest` names the same cause `/rebalance` prints. A sale out of a segment you set to 0% reads as `over-target`, since its target is zero. The rest are evidence turning against a name you hold, each selling its own share of the position:

- `structure-broken` - a close below the low of the sessions before it, from the market's own read.
- `regime-risk-off` - the segment's market state is defensive and the name's own composite reads bearish.
- `thesis-weakening`
- `overheated` - longs paying crowded funding.
- `stale` - a full holding window at cost.
- `ceiling-close` - a VN stock you hold closed at or just under its daily ceiling. The next open usually gaps up, and the weeks after have lagged the market. So your usual first take-profit share is sold at that open. Once that open has passed, the gap has already been paid out and nothing is proposed.

`structure-broken`, `stale` and `ceiling-close` are read on a short-horizon segment only. A long segment is not sold on a ten-session low, a flat quarter or one ceiling close.

When a trim and an evidence reason both fire, the larger sale wins, counted in board lots, and the row
carries that reason. A tie goes to the evidence.

- When the evidence asks for less than one board lot on a position you have not sold from, it holds as
  `sale-below-board-lot`, not as already sold.
- `over-target` fires on any drift that clears a board lot, and a name that rose into its own exit
  signal has drifted that far. Ranking them the other way would put a routine trim's size on a
  structure the market broke.
- The debate asks whether to keep or sell, as it does for a trim, and can only decline.

#### Two checks that run first

The pipeline's own stages run ahead of any market's gate, for every market:

- `profile-exclusion` - your exclusion list.
- `deployment` - refuses to add risk into a defensive market on a fully invested book.

#### Signals are settled; the price is live

Factors are computed only on settled bars, because on an unfinished bar a factor would keep changing. The levels stage and the standing check, though, ask for a live quote. So entry, stop and target are built against the price you are actually looking at.

Each market decides when it can give a live quote, and falls back to the last close otherwise, so nothing changes before the open or after the close. Whether a reading counts as live depends on the session it belongs to, not on its timestamp. A closing auction prints after the bell, so once the session settles, the market's own closing print becomes that session's close and the live row is dropped.

Evidence and price can end on different sessions. So every stored row carries an *evidence through* date: the newest settled session its factors and levels were read from.

- The report's closing lines print it whenever it differs from the run's own day.
- On a market that never closes, that is every run, because the bar for a calendar day closes at the next midnight UTC.
- The call's own date stays the day it was priced. Reuse and the outcome window are both keyed on that date.

#### VN specifics

**A VN price outside its own session's band means stale history, not a halted name.** No trade can print outside the daily band. So if the live price lands beyond the band worked out from the stored close, that stored close is on an old basis. Usually it is an ex-rights day the source has not adjusted yet.

In that case the run holds with `history-not-adjusted` instead of pricing levels on bad history. This check runs before the band-edge block, which would otherwise read the drop as a stock stuck at its floor. The next refresh that sees the corrected close rebuilds the name.

**A VN stock's factors print as an "at a glance" checklist**, grouped by side: in its favor, against it, then context. Within each group the strongest reading comes first. Each row shows its factor's own score gauge and headline readings, never a fixed pass/fail threshold. The foreign-flow row prints the foreign desk's net over the same sessions its score was measured on.

- Growth has no factor of its own, so it prints numbers only, under context. A factor reading near zero sits there too.
- Profitability and financial health share the quality score, so the second row leaves its gauge blank rather than counting it twice.
- A factor with no reading prints `—`.
- The REPL prints a grid; chat prints one row per line.

Readings the rows do not show stay in the calculation. Any market with a factor the checklist has no row for keeps the factor table.

**The VN market state holds until the score clearly leaves it.** A state is entered at +-0.25 and left only once the score is back inside +-0.15. That way a score hovering on the line does not change how much you deploy every day.

- `macro.regime-held` tells you when the band held a state that the bare score would have flipped.
- The state is remembered from the last stored rated reading within five sessions. An older reading means the daemon was off, not that the market was calm.
- This applies to VN only, the one market that stores its readings.

**A VN fund is read through the index it tracks.** Its two factors read that index. When the index's newest bar is older than the fund's, both carry `factor.input-stale`. Other differences from a share:

- The debate reads macro and liquidity methods instead of business valuation and quality.
- No reporting-deadline warning appears, since a fund files no issuer accounts.
- The level under the entry is a review point three ATRs away on a long horizon. Nothing trails it, so it never sits a single ATR under the close the way a share's trailed stop can.

#### A held name is planned without being asked

When you record a buy and no plan is standing for it, you get a levels-only hold row (`recorded-entry`) at the fill price. The ledger's single write path creates it, so every way in gets one: the slash command, the agent's record tool, a venue sync and a mirrored fill. Your write confirmation prints it; the agent's receipt does not.

The alert tick writes the same row, from the settled close, for any held name nothing watches, and sends one notice.

The name's stop, target and trail follow this plan until `/suggest` replaces it. A recorded plan never counts for the reuse gate and never starts a cooldown.

A run whose debate never answered (no model key, a role that failed, no budget left) decided nothing. It is shown to you with the reason but not stored, so it never replaces the plan already standing.

- A call's plan expires when the outcome tick resolves it; a recorded plan expires once the settled close has passed either level.
- Either way, the next tick plans afresh from where the name trades, floored at the old stop while that stop is still below the price.
- A plan priced by an older strategy version is replaced the same way, at most once a session, so a changed level policy reaches names already held. The notice goes out only when the stop or take-profit moved.

#### A stored suggestion whose levels the price has left comes back marked void

Each market declares the risk-reward its levels must still pay at the current price. Every market uses 1:1 today.

The plan's chase ceiling (the highest price still worth paying) is that same threshold solved for price: (target + R x stop) / (1 + R). The plan and the reuse check read the same value, and the ceiling never sits above the first take-profit. So if a market changes its floor, the price the plan prints and the price the check enforces move together.

- At or under the ceiling and above the stop, today's answer stands.
- Above the ceiling, or at or through the stop, the row is served with `suggestion.levels-void`. `/suggest <ticker> force` runs a fresh call.
- The stop is ATR-derived, so the rule scales with each market's own volatility rather than a flat percent.
- A market that declares no floor reads no live quote and keeps its answer for the whole cooldown. One whose quote cannot be read says so with `suggestion.standing-unverified`.

#### Setting the stop and target per market

`[trading.markets.<id>]` takes:

- `stop_loss_atr` - the stop in ATRs;
- `reward_risk` - the target as a multiple of the risk;
- `maximum_stop_loss` - a hard ceiling as a fraction of entry.

`stop_loss_atr` and `reward_risk` replace the market's own value for both horizons.

When the ATR stop would sit further away than the ceiling, the stop is pulled in to just inside it, never a tick past. The target and first take-profit are then placed off that smaller risk. Reward/risk stays the same, and size grows to fit the shorter distance. The plan carries `market.stop-capped`. For `gold-vn` the ceiling counts down from the shop's buy-back price, so the buy/sell gap comes on top.

Setting any of the three adds a suffix to that market's strategy version (`1.0.0+3f9a1c0b`). What that means for you:

- plans priced under your keys keep their own track record;
- they are never served back once the keys change;
- a held name is re-planned once;
- a stop only moves up, so loosening the keys never lowers a stop you hold.

Keys and ranges: [Configuration](configuration.md).

#### A crypto buy after a hot run rests below the quote

When a name has risen 25% or more over its last seven settled sessions, the plan does not chase it. The entry becomes a buy limit half an ATR under the live quote, standing for five sessions. The stop, take-profit, target and void price are all priced from that limit.

This was measured on 2026-10-15 over 81 names' hourly bars, counting the limit as filled only when a trade went through it after it was placed. On the plan's own exits it beat buying at the quote by 2.4% a trade (t 3.2, 85% filled).

The plan tells you to rest the order on the exchange as good-til-canceled, because `/trade` only places orders that fill on the spot. The rule is part of the market's level policy, not a setting.

#### Size

Size is budgeted on the entry stop, and the market state scales the whole order. The risk ceiling divides the per-trade budget by the ATR distance from entry to stop. It never uses a stop that a trail or ratchet later moved closer, because a tighter exit does not make the bet smaller.

The segment's market-state scale reduces the final size, alongside confidence and the trader's intent. So a defensive market shrinks a buy even when cash is not what limits it. `suggestion.size-scaled-by-regime` tells you when the market state was the tightest of the three.

The cash ceiling leaves room for what the order will cost: the buy fee and the `maximum_price_drift` a market order's own cash cap allows for the fill. The sizer leaves the fee room on every buy, and the drift room wherever the market's default venue places orders, since it does not know the order type you will use. So a buy sized to the cash you hold is not refused at `/trade` for the missing room. A market you trade by hand, such as VN equities or VN gold, never takes a market order from OpenAlpha, so it keeps only the fee room.

Every name in one `/suggest` batch is sized against the same book as it stood before the batch. So
each buy fits the cash and open-risk room on its own.

After the verdicts, "If you took every call above" lists what two or more buys would cross together:

- a sector or segment ceiling;
- the cash the book can spend (and, where one market's venues reach less, that market's cash);
- the room left under the open-risk ceiling.

A sale frees neither cash nor open risk until it settles, so only buys count. This is a note, never a
refusal. The open-risk figure reads each buy's stored stop, so when a stop was lifted to match a held
one, the note errs toward saying nothing.

#### Reuse on a market with no session boundary

A crypto "day" is only a charting convention, so reuse goes by age, not by date. A run at 23:00 UTC and one at 01:00 are two hours apart, not two days. A row younger than 4 hours passes the gate whichever day it landed on. The cooldown still counts sessions.

A buy also stands until it can no longer be taken as written. Its entry is the live quote, which can move a lot between runs: re-pricing the same crypto idea each day can shift its stop by up to 21%. A run hands the same buy back as `reused` when all of these are true:

- the newest call on the name is an unresolved buy inside its outcome window;
- you have not traded the name;
- the live quote sits between its stop and its void price;
- no settled session since has traded through the stop.

Anything it cannot read runs fresh, and `force` always does.

#### One focus, one call a day

A suggestion is identified by market, ticker, strategy version, **focus key** and day. Your own calls use the `default` focus. An agent with `[focus]` set stores its calls under a key built from that table. The key is sorted and de-duplicated, so reordering a list never splits a record.

Everything that looks up "the previous call" does it per focus: the cooldown and reuse gates, the standing thesis a new run checks, and the calibration that sizes a buy. A focus that only sets a horizon must not mix into yours.

- The exit plan, the verdict `/rebalance` reads and the trail that raises stops read only `default`: one book, one plan.
- Every focus is scored.
- A price history re-based by one factor (a dividend or a share issue) rescales every focus's open calls and plans on that name to the new price scale, and they keep counting. Any other restated price history voids them.

Every rate on every surface reads only calls whose window has finished: the calibration that tempers conviction and sizes a buy, `/reflect`, and the office and model records. A quick stop-out therefore cannot make the record look worse than it is before the winners have had their time.

A name outside the calling agent's focus is refused before any model call, and the refusal names the focus. The agent's screen is narrowed to its markets and sectors before ranking, so its board and header count the sector, not the whole market. `/suggest`, the brief, `/suggest stops` and recorded plans always use your own focus.

A focus call reads as a second opinion, and opens by saying so. It carries levels, thesis, debate and caveats. It carries no size, units, amount, order notes or `/record` hint, and neither its JSON nor its card shows the holding. Acting on one would open a position that no plan watches.

### Outcomes and track record

Each suggestion is later checked against the bars that followed it. It ends as `target`, `stop` or `expired`, with its return and, where the market has a benchmark, the benchmark's return over the same window.

Notices, `/reflect`, the brief and the office name a result from its status and its return together:

- A target whose runner gave the gain back, so the trade as a whole netted zero or less, counts as a miss.
- A stop the trail had raised above entry, so the trade kept a gain, counts as a win.

If the benchmark comes from a stale cache, or ends more than a session before the exit, you get no comparison at all rather than one over a shorter span.

**Window.** A call is read at the end of its own holding window.

- A call joins the record only once its window has passed: 4 weeks for a short horizon, a quarter for a long one. `/reflect` ends with how many calls already hit a level but are still inside their window; they are counted when it closes.
- A call left pending while the daemon was off, even past the one-year lookback, is still scored as it would have been at the time.
- If the bars for that window no longer exist, the call closes with no result (not a flat `expired`) and stays out of every scored count. `/reflect` counts it together with the rows closed because the data provider rewrote the price history in a way the plan could not be carried across.

A quote always prints inside its own session's range. So if a call's session bar no longer covers the quote it was priced on, a dividend or split has adjusted the series since. The call then closes the same way, instead of scoring levels on a price scale the series no longer uses.

**Fees.** Every resolved return is net of round-trip fees at the market's default venue (each venue's `fees`, through its `default_for`).

- A VN call pays brokerage and sell tax.
- A crypto call pays taker fees.
- A market with no priced venue pays a flat 0.1%.

The outcome formula version keeps rows scored with and without fees apart.

**VN limit locks.** When a session trades all day at one price stuck at its limit, nobody was trading on one side. The scorer books nothing on that side.

- Locked at the floor: a long's stop is held until the board reopens, then fills at that session's open or at the stop, whichever is lower.
- Locked at the ceiling: a buy's entry moves to the open of the next session that trades, and T+2 and the benchmark comparison both count from that fill.
- A target sale into a ceiling lock still fills, because buyers are queued at the ceiling.
- A call the ceiling kept out for its whole window closes `unfilled`: no trade, no result, out of every scored count.
- A name you hold that closes at or just under the ceiling is proposed for a partial sale at the next open (`ceiling-close`, under Selling a held name).

**Resting buys.** A resting buy fills on the first session that trades below its limit (a touch is not
a fill), at that session's open where it opened below.

- On the call's own day, only the move from the quote to the close counts, since the day's low may
  have printed before the order existed.
- On the fill session itself, the target counts only when the session opened below the limit (a gap
  fill at the open). A session that opened at or above it filled partway through, and a daily bar
  cannot say whether its high printed first. So the target is read from the next session.
- The stop is still tested on the fill session, as it is on every session before the target.
- A fill on a later session moves the day the purchase can be sold by the same number of sessions
  on a T+N market, as a ceiling-locked entry does.
- A limit unfilled by its last day closes `unfilled` the same way. `/reflect` counts those apart from
  calls that played out.

The band used is the one stored for the order session. So a new listing's wider first-day band also applies to its later sessions, and a lock in its first weeks can be missed.

**What the track record shows.** It starts with the calls it is drawn from:

- how many suggestions were made;
- how many played out;
- how many are still open;
- how many sit on a market with no price series and can never be scored.

Then it reports win rate, mean and median return, the benchmark comparison and **calibration by confidence band**. A rate without its denominator tells you nothing. And if high-confidence calls win no more often than low-confidence ones, that is the number worth reading next to the headline.

**Excursions.** A call resolved from this release on also records how far the price ran against it and for it before it closed. The unit is the risk unit: the distance from the entry the call was scored from to its plan's stop, never a trailed one. The figures are gross of fees. `/reflect` prints one line of medians:

- how far winning calls ran against you at their worst;
- how far losing calls did;
- how far calls the stop closed at a loss had run your way before it hit.

A median appears only once its group has 20 measured calls, the same floor every rate uses. A call resolved earlier has no figure, so it is left out of every group rather than counted as zero, and nothing is back-filled.

Every rate counts independent calls. A call that repeats one still open, on the same name and side, rides the same price move, so it is folded into the first. The brief re-issues a held idea every session, and without folding each of those rows would count as a separate outcome. `/reflect` says how many it folded.

The per-focus and per-agent records below fold the same way, each over its own focus's calls (just as `/reflect` reads one focus). So a focus reaches the reporting minimum only on independent calls, and its sample matches what `/reflect` reports for it.

The range next to each rate shows how sure that number is: with few calls it is wide, and two rates whose ranges overlap are not really different.

`/reflect` also says what you did with the calls that played out. It reads this from the ledger when the report is made and never stores it. A call counts as taken when a fill on its side, on the same instrument, landed between its order session and the day it was scored out. It prints two figures, each only once its group reaches the track record's reporting minimum:

- the average return of taken calls against passed-on ones;
- the mean gap between each fill and the suggested entry (implementation shortfall; positive means a worse fill).

A VN gold fill is recorded in the shop's unit, while its suggestion is quoted per tael. Before you trust the shortfall line for gold, check one recorded gold buy against its suggestion.

#### The board's own record

Suggestions are a handful of names a session; the screen scores a hundred. So every settled session,
the daemon logs each market's whole board, one per kind it ranks. VN funds are logged beside shares,
with the composite, factor scores, close and the providers the board was read from.

- Each row is scored on its close-to-close return over the market's own horizon window, against the
  benchmark where the market names one. The attribution block does not read that benchmark: the board
  is judged against the session mean.
- Both closes come off the series as it stands when the row is scored, so a later dividend or split
  moves neither.
- No stop, no target, no fees: this measures the evidence, not a trade.
- Each row names its providers, so a session a fallback answered can be measured apart. On a market
  with several boards it names the kind it was ranked as, so a fund's composite can be measured apart
  from a share's. Rows logged before this carry neither.

`/reflect` prints it as a second attribution block. As it grows, it becomes the sample the factor weights and confidence bands are fitted to. Each factor is scored per strategy version, the newest two per market, because a new version can change what the factor measures.

A factor is judged against the market, never against zero. In a falling tape every bearish reading would look right and every bullish one wrong, and that measures the market's move, not the factor. So on the board block a reading counts as right when the name beat the average of that session's board of the same kind, shares or funds, after a positive read and trailed it after a negative one, and the average shown is how far it landed from that session average. The suggestions block does the same against the benchmark of the call's market (VN-Index for VN, BTC for crypto), and judges a call on its trade return (clipped by its stop and target, from its entry, long side, before fees) over the same span as the benchmark, because a factor predicts the price, not the fee. Gold and VN gold declare no benchmark, so their calls drop out of that block. A name that matches its baseline exactly is neither right nor wrong but still counts in the total, and a row with no baseline is left out. On the names suggested, crypto calls are measured against BTC, and bought alts usually move more than BTC, so a bearish reading can look right there simply because alts fell harder; read crypto's per-factor record alongside the board section, which compares each name with that session's board average.

A research script measures the VN factors on history ([developer page](dev/trading.md)). Measured over
2025-01 to 2026-07, it explains four choices:

- why the VN stock composite carries no `size` or `sector-strength`;
- why `quality` is read but carries no weight in the score;
- why `trend` is read but carries no weight in the score;
- why the confidence cut points are fitted on its 79 weekly boards.

Over that stretch, a sector that had already run picked weaker names, and the best-run businesses did
not beat the board. Both pulled medium-confidence buys back to where low ones sat. The population is
today's listings, so read it as a shape, not a precise figure.

Quality still prints on the profit and health lines, still shortlists theme names, and still decides a
long holding's thesis sale where no annual report scores. Trend still prints in the factor table and on
the checklist's trend row; it did not rank the board in either half, and the composite ranked better
without it.

Sometimes a name stops trading while its market's benchmark keeps printing. Once the benchmark has printed ten sessions without it and reached the window end, the call resolves at the name's last close, marked as stopped. `/reflect` says how many. Nothing is filled in by guesswork.

If the market's listing still calls the name active, it waits thirty sessions instead of ten. The listing comes from a different source than the bars, so a feed that loses one name's series gets six weeks to be fixed before the name reads as stopped. A suspension the listing never reports is still booked.

#### Records per focus, and agreement

`/reflect` shows your own record (the `default` focus only), then a "By focus" block once an agent has called under its own focus. Per focus it shows:

- its resolved calls (independent calls, as above) and win rate;
- how often it takes the action the others take on the same name and day;
- where it went against them and both sides were scored, who was right.

An agent's record across every focus it has used is on `agent show`. Editing a focus never starts a fresh one, and old and new keys are never compared with each other.

The rules are the same everywhere they are measured:

- Calls group by name and day. "The others" are every other focus except the same agent's own.
- The majority is the action more than half of them took. A tie or three-way split is not compared.
- Holding is an action. An undecided hold (a run that failed) and a recorded plan are not a call and do not vote.
- A contrarian case needs both sides scored and a non-hold majority, so a hold majority is left out.
- Two focuses are flagged as one view when they reach the same call 95% of the time or more over at least 20 names both called, not counting names both held. Two agents that wait on everything are not shown as copies.
- Below 20 comparable cases only a count is printed, never a rate.

The `suggestion_track_record` tool returns the asking agent's own focus record and agreement. `GET /v1/suggestions?focus=` lists one focus's calls.

### Alerts and briefs

**Alerts** are price thresholds (`above` / `below`) that fire once and deliver to a channel.

**Delivery.** Each claim on a delivery expires after 60 seconds. A failed send is tried three times, waiting 30 seconds and then a minute between tries. After that, the delivery is given up instead of being retried forever:

- a system-armed alert is disabled. Because the notice never reached you, it is armed again after 15 minutes if its level is still expected. One that a reconcile pass disabled stays retired for as long as its row is kept (`[retention] days`);
- a brief's day is dropped and tomorrow's is scheduled;
- an alert you created with `/alert` is never disabled for a failed send. It is yours alone and nothing else would re-arm it. So it keeps retrying, doubling the wait each time up to an hour between tries, until the channel accepts it or you run `/alert disable`.

A chat whose pairing was revoked with `pair revoke` is different, because no retry can reach it. At the first refused send the alert is disabled, whether you made it or the system armed it, and so is the morning brief.

Exit and screener alerts go to the brief's chat. So while that chat stays revoked they are not armed, even if the brief was already off. Pair the chat again, or run `/brief enable` from another chat, and they are armed again.

**Evaluation** is bounded and shared:

- A tick pages through the active alerts, up to 40 pages, and picks up where it stopped on the next tick. Below that many, every stop or target is checked each minute.
- One quote is fetched **per instrument per tick** and reused by every alert watching that name. That is faster and kinder to the source's rate limit. It lives for one tick only.
- Thresholds compare against the **session's high and low**, not just the last price, so a level touched between two checks still fires. An alert created after its session opened reads only the last price for that session, because the high and low include moves from before it was watching.
- On a dealer board (VN gold) an alert watches the **buy price**, what the shop pays you: the same side your holding is valued on and its stop and target are watched on, so one holding never reads as crossed in one place and not in another. Only that last price is read, with no session high or low. The list, the confirmation, the notice and the brief name the side ("buy price"), and the distance in `/alert list` is measured from it. An alert you set before this keeps its threshold and is now read on the buy side.
- Alerts on a hard-closed market (a weekend, the lunch break) are skipped rather than burning live quotes. Pre-open and post-close still evaluate against the settled close.
- A missing or non-finite quote leaves the alert active and reports why. An alert that silently stops watching is worse than one that says it could not look.

**Two kinds of alert.** An **operator alert** is one you create with `/alert`. A **system-armed alert** carries a fixed identity the arming pass reconciles against. Crossing detection, retries and disabling work the same for both.

| Armed for | Threshold |
|---|---|
| Each actionable suggestion behind a position you hold (exit alerts) | The plan's stop as trailed today, and its target |
| Every watchlist and held name (screener alerts) | One band either side of the settled close |

A market that declares a trail raises the stored stop every settled session. The raised level arms as a new alert, and the old one retires. If that write fails, it is tried again on the next tick instead of waiting for the next session.

If you re-run `/suggest` the same day and it replaces a buy, the level the trail had already reached is kept whenever it sits above the new plan's stop. A stop never moves down.

One alert tick first delivers what is due, then runs the two arming passes, each on its own.

- If one pass fails, it is logged (`trading.alert_arming_failed`) and the other still runs. Price alerts keep delivering whatever happens to the arming passes.
- Inside the exit pass, if planning fails for one holding, that failure is logged with its ticker (`trading.exit_holding_failed`). That holding keeps the plan it had, and the other holdings are planned as usual.
- If the delivery step itself fails, the loop still stops, as before.

Both passes **reconcile** instead of only adding: they work out which alerts should exist now, arm what is missing, and disable what is no longer needed. An exit alert follows the book, so a ledger edit that changes your positions turns alerts on or off on the next tick. A screener band belongs to its settled day, so yesterday's bands retire on the first tick after the next settle.

The screener band is `average daily range x breakout_range` on either side of the settled close, measured over `breakout_sessions` (both under `[trading.alerts]`). These settings decide when you are notified, not what a suggestion means. A name with fewer than five usable sessions in the window arms nothing, because an average built on missing history fires on noise.

**Briefs** are the one daily run: a single pre-open morning brief. There is no after-close run. Resolved suggestions and fired alerts fold into the next morning's brief.

- Sections that could not be built are marked `unavailable`.
- Sections with nothing to say that day (no alert fired, no market-state change) are `omitted-by-policy`.

The two are kept apart because only one of them is a problem.

Each market's block prints its prices (one line per index, VN-Index first) and breadth, the dealer board where the market has one, support and resistance, sector rotation, foreign and proprietary desk flow, the index review and upcoming events, the names the brief covers, the market's own headlines and, where the market has them, derivatives, sentiment, the movers and leaders, fx, the futures basis and the VN gold premium over world gold, one "Label: value" line per figure as `/overview` prints them. Derivatives keep the funding rate and the share of accounts leaning up against those leaning down; the rest of the market is on `/overview <market>`. The brief in the CLI, on Telegram and on the office page has the same blocks in the same order.

The title block ends with a one-line **strip** of the figures a reader checks first: the home market's indices first (VN-Index and VN30, or the Nasdaq Composite), then the other market's, SJC gold, world gold, bitcoin and the dollar against the dong. A market the brief has no block for prints no cell, and neither does a figure whose block does not carry it (the dollar rate shows only where the Vietnam block reads it, on a Vietnam-home brief); a figure its block carries but could not read prints a dash, because a missing price is not a zero. A close from a day other than the brief's session carries its date, so an older bar never reads as this morning's. When the figures belong to an earlier session than the day the brief was read, the title names that session; the session is the home market's.

VN gold shows the dealers' board when they have revised it. Most mornings they have not yet, so the block shows the last settled SJC bar instead, dated by its day and with its move when a day before it exists. It carries no premium then, because the premium needs the live board.

Any market whose prices did not come back says so in its heading ("No fresh prices") instead of repeating a cache warning.

With a Vietnam home, the macro backdrop adds a **World markets** block after the macro read: the S&P 500, the US 10-year yield and Brent crude, each dated by its own observation. A figure with no value adds no row. Brent states its level only, because the feed names no contract and a move across a roll would read as a day's move. The S&P 500 comes from FRED and needs its key; the row names its source beside it (S&P Dow Jones Indices, via FRED). A macro input or world figure older than its source normally lags is marked as stale beside its date, with no change to the score.

With a Vietnam or US home, the brief opens with one **market story**, found by code with no model call and no cost, and a look
back at earlier ones.

- **The look back** checks the watch conditions of a story told on an earlier session against today's
  figures, and says whether the story held. It covers only stories the current home market told, so
  after you switch home, the earlier market's stories are not scored.
- **The story** names one thing the home market did that is out of the ordinary. It has a hook,
  the figures behind it, a reading marked as inference, what could make that reading wrong, and what
  to watch next.
- A story is told once, on the first session it appears. While it keeps going, the look back carries
  it. Once the look back has let it go, the brief says it is still going on and for how many sessions.
- A session with nothing unusual prints a single quiet line. A session whose only signals are stories
  already told says there is no new story instead, and says nothing more when the look back above
  already carries every one of them.

The story reads only the market and the last settled session, never your book and never a live price.
It is absent when the brief has no block for its home market: the segment is switched off and you hold
and watch no name there.

A US home tells one of two stories, both read off the board's breadth and the stored SPY and QQQ bars.
A **breadth shift** is the share of board names above their 50-session mean moving 12 points or more in
5 sessions. A **distribution cluster** is SPY or QQQ at 8 or more distribution days in the last 25
sessions; the index sitting above its own 50-session mean is shown against it. Next, the shift watches
the share of names above their 50-session mean go 6 points further the same way (the read gets firmer)
or return to where it stood before (the read was wrong); the cluster watches that share fall 6 points
(firmer) or rise 6 points (wrong). Each has 5 sessions. The thresholds were
measured on the US board rather than taken from Vietnam, because US breadth swings far more. On the
board's own history the shift gives a new story about 3 times in 60 sessions, and a distribution
cluster begins about 3 times in 60 and holds for about 14 of every 60 sessions. On the S&P 500's own
ten-year breadth the shift would begin about 6 times in 60, so it can run busier in a stormier market.

A brief reads in this order:

1. an **operator** block that opens with your book, so you see what you hold before any market commentary;
2. one **market** block per market, headed by that market's own name and glyph, with only the sections that market publishes;
3. an **actions** block last.

| Block | Sections |
|---|---|
| Story, above every block | `thesis-review` `story` |
| Operator | `session-delta` `book-summary` `resolved-suggestions` `fired-alerts` `position-exits` `unwatched-positions` `stale-positions` `positions-in-loss` `cross-asset-pulse` `trade-sides` `drift-nudge` `monthly-scorecard` |
| Macro backdrop | `regime-shift` `macro` `world-markets` `deposit-rate` `macro-headlines` `economy-headlines` |
| Per market | `market-prices` `market-quotes` `market-board` `breadth` `range` `sector-rotation` `foreign-desk-flow` `proprietary-flow` `derivatives` `premium` `leaders` `leaders-24h` `movers-session` `movers-24h` `sentiment` `basis` `fx` `index-review` `events` `recent` `headlines` |
| Per market, `/overview <market>` only | `reading` `tape` `turnover` `sector-turnover` `market-cap` `taker-flow` `etf-flows` `positioning` `disclosures` |
| Actions | `cost` `suggestions` `cross-asset-suggestions` `next-actions` `discipline` |

On `/overview equity-vn` the Vietnam block adds two readings the brief does not carry. **Who bought, who sold** splits one session's net buying and selling over the HOSE and HNX boards into foreign investors, proprietary desks and everyone else (the exact opposite of the other two). It anchors on the newest session the proprietary figures cover and says so when that session is earlier than the settled one. **Where the money traded, by sector** (`sector-turnover`) lists the five sectors with the most traded value, each with its share of the session's market total (the shares add up to less than the whole, because some names carry no sector) and its multiple of its own 20-session average once earlier sessions exist.

The two level sections, `fired-alerts` and `position-exits`, print a VN stock's levels in board points, as `/portfolio` and `/alert` do; the scale is stated once at the foot of the brief.

Each market publishes only the per-market sections it has data for, so adding a market adds its block and no new section. Crypto publishes its own composite but does not own its region. It shows that composite on its own `/overview` block, with the same score, driver, missing and coverage rows, while the region reading above it belongs to the region's owner.

**Reading order.** Every report opens with its answer and closes with its fine print:

- `/suggest` heads with the call (`BUY`, `NO ENTRY today`...), then one price level per line, then the reasoning and what would prove it wrong, then the factors and debate. The evidence day, profile, board scale and index-tier note close the report.
- `/rebalance` titles itself with the plan in one line (how many names to buy or sell and the money involved); each order keeps its first slice and weight, and NAV and profile close the page.
- `/portfolio` puts a cash-above-target warning right under the headline, and splits cash on hand from profit and loss.
- `/overview` prints a macro driver table once: a second market reading the same composite says so in one line instead of repeating it.
- Headlines and citations print as their sources publish them; one in a language other than yours is marked, e.g. `(Vietnamese)`.

**Ladders** show where a reading sits between two ends. The left end is always the one against the reader, and `●` is the reading itself. A reading past either end sits outside the bracket.

- `/overview` draws the composite on a `-1`..`+1` gauge with `┼` at the market-state thresholds, and each driver between its bearish and bullish anchors. For a rate the bearish anchor is the larger number, so the ladder does the flip for you.
- Each `/portfolio` row with a plan draws its live price between the stop and the take-profit, on its own line and labeled with both prices.
- A suggestion draws none. A fresh plan's first take-profit sits one risk unit above entry, so the dot would always sit in the middle and say nothing.
- Tool results relayed by the model print plain wording, with no glyphs to copy.

**Segment bars** appear only on phones, under each segment's head line. Each bar is 20 cells of 5% of NAV, so bars compare across rows.

- `█` is what you hold (`▌` is a half cell).
- `○` is the one level the row is read against: the target in `/rebalance`, the cap in `/portfolio`. A legend under each table names it. The `○` is hollow so it stays visible inside the filled part.

The REPL keeps the plain grid, whose aligned numbers already tell the story. `/profile` draws no bar, because it shows settings, not holdings.

**Next index rebalance.** The brief names the next FTSE GEIS or VN30 rebalance session, worked out from the review rule rather than from a list someone maintains.

- The day before, every VN suggestion on a stock in the index carries the date as a caveat.
- On the session itself, a new buy is refused and held names show the caveat instead.

There is no setting for this: the dates are the exchange's.

**Suggestion sections run last and cost the most**, on the brief's own share of the budget. If it runs
out, those sections are lost, never the whole brief.

- Each runs a **lean** debate over every held name in its scope first, then the watchlist:
  `suggestions` for VN, `cross-asset-suggestions` for every other market.
- A name whose debate never finished (no key, a failed role, no budget left) reads NO CALL with no
  confidence beside it, not WAIT. Nothing was decided, and the plan already in place keeps watching it.
- A call served from earlier in the day, on a book you have changed since, is named once at the end of
  the brief with `/suggest <ticker> force` to redo it.

A held name is never cut, because its run is what re-prices the plan:

- a fresh stop (ratcheted, never below the standing one);
- a fresh target;
- the standing take-profit, kept until its first slice is sold;
- any reduce reason, which the exit alerts arm on the next tick.

On an ex-date the price opens at the exchange's reference price (less a cash dividend, spread over a
share dividend or bonus issue, blended with a rights issue's subscription price), while the stored
history only catches up at the next refresh. From that morning on, before the open included, the run
scales the stored prices, a quote still showing the last close, and the standing stop and take-profit
by the same ratio, onto the tick grid. The gap is then not read as a fall, the stop keeps its distance,
and the exit alerts watch the morning brief's plan on the new basis all session. The evening before
still prices against the close it watches. Rights priced at or above the close change nothing. An action
whose terms the provider has not published cannot be scaled, so that day's plan starts fresh instead
of carrying the old levels. Either way the plan says so.

Actions that go ex on the same day are priced by one formula, the way the exchange sets the reference
price: the cash comes off, and the new shares are spread over everything, so the order the provider lists
them in changes nothing. When two ex-dates fall before the history catches up, a plan already scaled for
the first is scaled only by the second, never twice. A plan written from a fill you record after an
ex-date is read the same way, so its entry and its stop stand on one price basis.

The brief's events list shows each action's terms where the provider publishes them: a cash
dividend's amount per share and payment day, the new shares per share held, and a rights issue's
subscription price. A held name with a cash or share dividend in the window gets a line under what to
do first: the cash or the shares land weeks after the ex-date, and only a recorded `dividend` or
`distribution` row puts them in the book. The ticker card's events show the same terms on one line: the cash per share, the new shares per 100 held, the subscription price and the payment day.

The check that lowers confidence on a buy that averages down measures against your cost less the cash
dividends the units still held have earned: each lot earns every dividend that went ex after it was
bought, whether or not the cash has landed. Otherwise every ex-date would read as a loss. It reads the
dividends inside the corporate calendar the run already fetches, about six months back. A lot bought
before that window may have earned dividends the read does not reach, so the suggestion says some
dividends may not have been counted.

The warning says "after dividends" only when some were taken off the cost. A dividend with no published
amount counts for nothing, and so does a corporate calendar that could not be read; the warning then says
some dividends could not be counted, so the drop may look bigger than it is.

A name already suggested today is served from its row at no cost.

`next-actions` runs after everything because it reads the other sections' real results. It suggests `/rebalance` only when something drifted and `/alert` only when one fired.

What the brief cost sits below a rule at the very end, since it belongs to the whole brief. Splitting by market keeps a figure from being reported twice under two headings: the domestic gold premium belongs to `gold-vn`'s block, and futures positioning to `gold`'s.

A brief that holds a call a model argued (a suggestions section) opens with the same AI-generated line, in the CLI, in a chat app and on the office page; a brief with none does not.

**Timing.** The default send time is 08:15 in the **market's** timezone: 08:15 in Ho Chi Minh City, not 08:15 UTC and not wherever you happen to be.

A brief is only sent before the open. A market that trades round the clock, or a day the market is shut, counts as before the open. So a brief is never built or sent mid-session or after the close. Before any tokens are spent, a quick check confirms the previous session produced a bar.

After downtime, the missed mornings are not replayed.

- A scheduled day that has already passed is skipped with a `trading.brief_stale_day_skipped` warning,
  and the schedule moves to today.
- Today's brief still goes out late if the daemon starts after the send time but before the open.
- If the daemon starts after the open, or a retry lands after it, today's brief is skipped with a
  `trading.brief_past_open_skipped` warning. The chat gets one line saying so, and the next morning's
  is due.
- A brief whose build starts before the open but finishes after it is still sent, with a first line
  saying prices have moved since it was written.

If all three delivery attempts fail, that day is given up, not your subscription. The schedule moves to tomorrow, `trading.brief_day_abandoned` is logged, and a notice says today's brief was dropped. That notice is sent best-effort through the channel that just failed, so it may not arrive. Only `/brief disable` turns the morning brief off.

- `/brief enable 07:30` sets your own time.
- `/brief enable` with no time follows `[trading.briefs] send_time`, so editing config later still moves the brief.
- Enabling again after today's brief went out starts tomorrow. It is refused while a brief is being sent. That refusal is checked at the moment of writing, so a send that starts between the check and the enable keeps going, and the command tells you a brief is being sent.
- `/brief` alone shows today's brief, building it when none is stored for today or the stored one predates a change to your profile. An earlier day's brief never stands in for today's.
- `/brief disable` stops delivery.

#### Readings that stay in the bell

Three kinds of reading go to the bell in the app and to no chat, so a quiet day stays quiet on your phone: scored calls, news on names you hold, and a hard drop in the region's index. To get one in your chat as well, add its kind to
`[notices] chat` in `config.toml`: `call-scored`, `held-news` or `index-drop`. Any other
name stops the daemon at start and lists the valid ones. Nothing else the daemon sends to a chat changes.

- **A call was scored.** When the track record closes a call you were given, at its target, its stop or its expiry,
  you hear about it once. You see the result net of fees, next to how the market's own benchmark did over the same
  span where the market names one.
  - Only a call whose window ended within the last couple of days is reported, so the first pass after an upgrade
    does not flood the bell with old results.
  - Only calls in your own record reach the bell or a chat. A second opinion from an agent with its own focus shows
    only live on the office page, at that agent.
  - The card for that call has the full picture.
- **News on a name you hold.** One notice per held name per day, with the headline and its source, for a story
  published that day. An older story the daemon archives later is not announced.
  - It covers only names the daemon has already read. Headlines are archived when a `/suggest` or a chat about the
    name reads them; nothing fetches news for your holdings on a schedule.
  - After a restart it does not repeat the day's headlines.
- **The index falling hard.** When the region's index is down at least 1.5% in a session. It fires once per session,
  and is checked every few minutes while that session runs.
  - It says how many of your holdings in that index's market are down, counted only from a live quote of this
    session, and whether any has broken its stop.
  - If some holdings could not be priced, it says how many it could not check, and never claims that none broke.

### Themes

`/themes` is the top-down read of Vietnamese equities, and it stops short of a trade. One run:

1. updates the themes you already track;
2. looks for new ones forming from macro figures, commodity prices, sector moves and news;
3. for each approved theme this run's read keeps active, maps the sectors it reaches, shortlists companies in code (up to five per benefiting sector) and reads them three at a time.

It gives no prices. `/suggest <ticker>` gives entry, stop, target and size.

Commands:

- `/themes` runs it. It costs model calls, capped by `[trading.themes] maximum_cost_usd`.
- `/themes run <id>` re-checks one tracked theme with its sectors and companies, looks for no new ones and reports on that theme alone, without the track record.
- `/themes show` shows every theme still on the list (tracked, invalidated or waiting for approval) as it was last read, for free. Rejected and retired themes drop off.
- `/themes approve|reject|retire <id>` moves a theme.
- Over MCP only the read-only `themes_view` tool is exposed.

A `/themes` report opens with the same AI-generated line; the themes list on the office page opens with it too. A model asked about the report afterwards reads it without that line.

The theme analyst uses `[[model_tiers.themes]]` when configured and `[[models]]` otherwise.

**Code scores, the model reads.** A theme, sector or company score is arithmetic over the model's
ratings and the run's figures, never a number the model produced. It carries a confidence showing how
much of the read it stands on.

- A proposal is judged on its own case and must name the sectors that stand to gain. It lists every
  condition that would end it, so approving it approves the exit too.
- When a check cannot reach a tracked theme's sectors, the report keeps the sectors and companies from
  the check before, and says which one.
- Stock opportunities list only names read with at least medium confidence. A low-confidence name,
  such as one with no P/E to value it on, stays under its sector, marked.
- A tracked theme whose sector check found no sector that gains scores no reach, rather than leaving
  that part out. A check that failed leaves it out.
- The "was" beside a score only compares scores made the same way, and an ended theme shows its
  reason, not its odds.

**Earnings are a base case.** A read prints `base case earnings per share (EPS) {growth} over {months} months`, with the growth signed and no probability attached. A target P/E is refused only when it is above the name's own five-year high. Readings above the hard cap of 200 are left out of the range.

**Each stock read is scored later.** The `theme-outcomes` job compares it with VN-Index at 3, 6 and 12
months from stored bars (no model call), and `/themes show` prints how each score band has done.

- A name or sector read under several themes in one run counts as one bet, at the mean of its scores.
- Each score bucket prints its result vs VN-Index once it holds 20 reads. Whether high scores beat low
  ones is judged only when every bucket has its 20.
- Only reads scored the current way count, so a change to the score weights starts a fresh record.
- A name listed for under a year is measured too, from its close on the day it was read.

**Code keeps the model honest.** Code builds the evidence bundle and gives every item in it an id (`M1`, `C3`, `N12`); the model can only cite those ids. The theme analyst is the only trading persona with a tool, `research`.

- It updates `active` and `weakening` themes one at a time, then proposes new ones against the titles and theses already known.
- A claim citing an id the bundle lacks is dropped, the model is re-asked once, and a read still without counter-evidence is dropped.
- A proposal needs two origins of support, one of them macro or commodity, and one to three sectors that gain.
- A proposal's end conditions are asked to name a figure, a threshold and a period, to watch a driver or a sector that gains, and not to be true already. That rule lives in the prompt; code does not check it.
- A theme is marked `invalidated` only when one of its own conditions is backed by hard data. Its sectors and companies are no longer read, and the report suggests `/themes retire <id>`.
- Only you make a theme `active`, reject it or retire it.

**One budget, one run at a time.** A run draws on one budget, the lower of `[trading.themes] maximum_cost_usd` and `[budget]`, and on one research quota. Only one run goes at a time per process.

- It writes nothing until every step has answered, and status changes touch only themes still tracked.
- A budget halt ends the stage and names the steps it skipped.
- A board that cannot be read skips the company stage and reports a `screen` gap.
- Each theme starts from its own latest read, so the last run is never the whole picture.
- News is every headline archived since the oldest last read among the run's themes, whenever it was published, so a story archived late is not missed. A theme read more recently than that may see a few headlines twice.

**From theme to company.** For each `active` theme, it works in four steps:

1. Code reads the board, the sectors, the stored quarters and one day of valuation ratios, once.
2. The analyst maps the theme to at most three ICB super-sectors, each with a cited counter claim.
3. Code shortlists at most five names per sector, from the board's survivors whose quality factor fired. It drops weak Piotroski scores, Beneish flags, negative free cash flow and non-positive return on invested capital.
4. The analyst reads the names three at a time, without `research`.

**Company reads are checked.** Code re-asks once, and then drops the name with a note, when a stock read:

- has scenario odds that do not add up to 100;
- has a target P/E above the name's five-year high; or
- gives an "earnings" verdict that cites no accounts figure.

Code, not the model, works out crowding and earnings surprise. A signal that was not read never makes a name crowded, and a name whose newest quarter is more than two quarters behind the calendar is not read.

**How a score is built.** Theme, sector and stock reads each get a 0-100 score from fixed weights, stored with the run.

- A part that was not read drops out of the weights instead of counting as zero, and a read with under half its weight read stays unscored.
- An invalidated theme, and a sector it hurts, is never scored.
- Confidence comes from the weight read and from the figures the read's own case cites, never from how far apart the parts are.
- The parts are stored with the read, so a score can be recomputed.
- The report calls it the theme score and prints it out of 100. One line above the first theme lists a name's parts by weight, heaviest first, and says it is not the -1 to +1 composite `/screen` and `/suggest` print.
- Each sector in the top sectors list names every stock read under it with its theme score, so a theme whose names rank below the top five still shows them.

### Background operations

These run in the daemon, with more when a venue has exchange credentials. Each runs at a default cadence built in and does nothing when nothing is eligible. Failure behavior is in [built-in jobs](operations.md).

| Operation | Every | Batch | Registered | What it does |
|---|---|---|---|---|
| `alerts` | 60s | 50 | always | Deliver what fired, then reconcile exit and screener alerts against the book |
| `briefs` | 60s | 50 | always | Build and deliver briefs on their schedule |
| `outcomes` | 12h | 50 | always | Resolve pending suggestions against later bars |
| `macro-extract` | 12h | 3 | always | Read statistics-office (`nso`) reports and matching press items into stored macro series, on the `extraction` model tier |
| `theme-outcomes` | 12h | 50 | always | Score `/themes` company reads against VN-Index at 3, 6 and 12 months, from stored bars; no model call |
| `refresh` | session-aligned | - | always | Refresh every market still in use, then record order flow, then log each market's settled board and score earlier boards that reached the end of their window (see [the board's own record](#the-boards-own-record)) |
| `intraday` | schedule-aligned | - | always | Deliver the intraday read on the region's configured fire times, idling between them; a fire more than `[schedule] late_grace_ms` late is skipped, not sent late |
| `exits` | 60s | 50 | a venue has trading credentials | Reconcile what rests at the exchange against the book, and trail the stops it holds |
| `intents` | 5m | - | an order service exists | Settle an order the exchange took that the book never got; reaches no venue |

The last two do not exist on an install with no exchange credentials, which is why two books can show a different number of loops. A venue with no credentials cannot rest an exit, and with no order service there is no unsettled order to fix.

The alert loop runs in order (deliver, arm exits, arm screeners), so an alert is never delivered by the same tick that armed it. Order flow runs with refresh because it records one row per name per settled session, which is the moment refresh already waits for.

Only the `[trading.refresh]` cadence can be configured. The alert loop and resting-exit reconciliation run every 60 seconds, and missed-fill settlement every 5 minutes; those are fixed. The rest (`briefs`, `outcomes`, `macro-extract`, `theme-outcomes`) are paced by what they cost.

#### How refresh is scheduled

Refresh follows the trading calendar, not a fixed interval. It fires at two moments:

- when each session settles (the close plus the auction lag, the same moment that decides whether a session counts as settled);
- 90 minutes before each open, so the morning brief and the first screen read fresh data without waiting for a fetch.

Every market with its own hours sets its own tick. The configured interval still applies, as a ceiling, to markets that never close and to an empty registry.

Refresh covers every market you still use. A market counts as in use when:

- its segment is switched on in your profile; or
- you hold a name there, watch one, wait on a call to be scored, or get a scheduled brief built on it.

A switched-off segment drops out only when none of those still needs it, so a holding's stop is never left without prices. Until a profile is saved, the seeded default profile decides, so a fresh install refreshes only your home market and crypto, not every market. If that list cannot be read, everything refreshes. The morning brief describes the same list, and naming a market on `/refresh` refreshes it either way.

Markets refresh at the same time, not one after another. They share almost no sources, the pacer controls the few they do share, and making each wait for the previous one would only add up the waiting time of unrelated hosts.

Inside the VN board the same idea applies. Price history, financial ratios and trading flows load at the same time. The macro read and the financial reports wait for them, because both read what those three just stored.

**One sweep per market at a time.** If you type `/refresh` while the scheduled tick is running, it joins that fetch instead of racing it. `/refresh force` is the one case that waits its turn instead of joining. An unforced sweep may skip data it thinks is fresh, and redoing exactly that is what `force` asks for.

`/refresh <market>` sweeps only that market. A name that is not a registered market gets the usage line instead of silently doing nothing. A command that joins a sweep already running says so and names the market it waits on. Every progress line names its market; without the name, the line would flicker between the markets sharing it.

**Only coins you can buy where you trade.** The crypto screen keeps a coin only if one of the venues you trade at lists it: the market's default venue (`default_for`), any exchange whose key you saved, and any venue a row of your book names. A coin none of them lists lands under "Removed" with that reason, so a book kept at OKX is never offered a coin only Binance sells. When none of those venues publishes a listing, or the book cannot be read, every venue that holds crypto counts, so the board never comes back empty.

**What reading the board cost travels with the pass.** The crypto sweep plans against the ranked market-cap board, and its sources publish different depths (750 rows, 250 and 100). A sweep that fell back to a shallower source covers only part of the field, yet every count it reports would describe that part as the whole.

So the board's own caveats and `market-data.universe-shallow` reach the result, just as `/screen` and `/overview` already report about the same sweep. A result where every target failed still gets `source.no-available-provider`.

**A refresh caveat names its own kind.** `/refresh` prints each data kind as a row. `/overview` and `/brief` gather every caveat into one list without duplicates, where a note like `1 of 23 pulls landed` would leave you asking "of what?". So each caveat's sentence names its kind wherever it shows up, and the refresh view prints the notes under the market, not under a row that would repeat the kind.

**A failed refresh is named by the reads that follow it.** When a scheduled refresh could not fetch a kind, or could not replace it and kept the older copy, the data you read afterwards is no newer than before, but its date alone would look current. So every later read of that market carries a note naming the kind and the session its data is no newer than, such as "The last refresh of price history failed; the data is no newer than the 03/11/2026 session." The note goes away once a later refresh of that kind succeeds. A kind that carries this note is left out of the general "working from data that stands at ..." date, so it is stated once. A kind that failed before it could record anything leaves no note.

**Who was in charge of a session is recorded once, or not at all.** Every refresh records the buy/sell aggressor split (whether buyers or sellers drove the trades) for each name you hold or watch. Neither source behind it lets you ask for a date. `kbsec` answers with whatever session its board holds right now, and `vietcap` pages backwards from the newest trades. So the split can only be read between the moment the session settles and the next open.

The refresh schedule puts two passes inside that window (15:15 and 07:30 for a VN board). After the open, that session is gone for good. So a name the sweep could not record is named under its market in the `/refresh` view: a miss that no later pass can fill is a permanent hole in the series. The sweep covers only the markets that refresh covered, so `/refresh crypto` spends none of a VN source's budget.

A name you neither hold nor watch is never swept, and that includes every buy candidate. For those, `/suggest` reads the buy/sell split itself for the session it is judging, and stores nothing. A stored row would otherwise show up in a brief section that lists the names you follow. Both readers ask for the same day, so a stored row from an earlier session never stands in for the session being judged.

**One trading-flow signal on every VN screen row:** a *foreign flip*. It fires when foreign investors, who had been net buyers on average, suddenly sell: net selling as a share of turnover falls two standard deviations below that trailing average, after a rise of 3% or more over four sessions.

It changes no score. A suggestion on a name showing it carries it as a caveat. The factor log records it too, so the forward record can show what it was worth before it is ever given a weight.

**Crypto reads its own trading flow.** Two signals ride on every crypto screen row and are logged with its factor scores:

- A *washout that held*: a session down at least 5% over four sessions, on relative volume of at least 1.5, closing in the bottom fifth of its range, whose low every later session has held, read for the two to four sessions after it.
- A *leverage-led rally*: open-interest contracts up at least twice as much as price over the same three sessions, on a rise of 5% or more.

Neither changes a score. A suggestion on a name showing one carries a caveat. The first says that selling here means selling the low; the second says the rise is carried by leverage rather than by spot buying. There is no setting: the thresholds are strategy policy, versioned with the crypto strategy.

**Crypto factors, equal weight:** trend, funding, the retail long/short lean, turnover velocity and volatility.

- Trend is the only price-strength reading, on purpose. Momentum and the distance to the 200-session high were checked against what coins did over the next one to four weeks. They added nothing and moved in step with trend, so keeping all three would have counted one opinion three times.
- Funding and the long/short lean are contrarian: the side paying to stay in, and the crowd already in, have less left to buy.
- The lean is Binance's global long/short account ratio, stored with the funding row. There is no setting for it.

**Boot.** The first refresh gets a **60-second budget**, and after that it carries on in the background.

- If the store already holds recent data, the refresh finishes inside the budget.
- If the store is empty or old, the budget runs out, the daemon starts accepting work anyway, and the sweep finishes in the background. Data is fresh eventually, and always correct.

Nothing stops the sweep at the deadline, because a stopped scope writes no attempt row and the next tick would have to redo all of it.

### Costs and limits

Costs are tracked per run. Daily, monthly and per-run caps are **opt-in**: `0` means uncapped, which is the default. A soft warning fires at 80%. Loops are bounded by turn and duration caps and a loop detector.

The loop detector does not halt a run:

- On the second near-identical call it blocks that one call with a redirect the model can read.
- On the third it **closes the tool surface** for the rest of the run. The transcript already holds every result the model fetched, so a run that ends in an answer built from them beats one that ends in a halt code.

The tool-call budget still halts, because it is a budget.

The debate runs its personas on the `debate` model tier when one is configured, else on the primary chain. A board debates five names at a time.

### Surfaces

Every capability is reachable through these surfaces, from the same services.

**Tools** (for agents), with `order_place` and `order_exits` added when a venue has trading credentials. Some are offered to the model up front: `market_overview`, `market_screen`, `market_price`, `market_bars`, `market_events`, `market_sector_strength`, `macro_risk`, `vn_foreign_flow`, `portfolio_view`, `portfolio_record`, `profile_update`, `suggestion_run`, `suggestion_batch` (and `skill_view`). The rest are found through tool search when a turn needs them.

The up-front list is kept short on purpose. A tool goes there only when a model that could not see it would answer from the open web instead, with numbers that sound right for facts this product already holds. Every up-front tool costs tokens on every turn, so the whole up-front set is capped at 23.

Tool search only blocks a call it had to *guess* at.

- A call by exact name loads the tool and runs it.
- A call matched only by similarity is blocked. The result names the loaded tools and ends with a `hint` saying what to call.

Up to eight searched tools stay loaded, and the oldest is dropped first.

The full set:

`market_price` `market_bars` `market_overview` `market_events` `market_accounts` `market_news` `market_screen` `market_sector_strength` `market_sentiment` `market_funding` `macro_risk` `vn_foreign_flow` `vn_futures_basis` `portfolio_view` `portfolio_history` `portfolio_review` `portfolio_rebalance` `portfolio_record` `portfolio_update` `portfolio_remove` `watchlist_update` `profile_view` `profile_update` `profile_segment` `suggestion_run` `suggestion_batch` `suggestion_track_record` `alert_manage` `brief_build` `brief_manage` `themes_view`

**Slash commands** (chat, REPL): `/setup` `/record` `/update` `/delete` `/transactions` `/portfolio` `/profile` `/watchlist` `/price` `/market` `/overview` `/screen` `/sources` `/glossary` `/suggest` `/themes` `/rebalance` `/reconcile` `/reflect` `/alert` `/brief` `/refresh`, plus `/trade`. `/trade` places orders once a venue has trading credentials and otherwise names the keys it needs. Full grammar: [Commands](commands.md).

**Terminal chat** uses the same slash commands as every channel:

```bash
openalpha chat --message "/setup"
openalpha chat --message "/record deposit vps 100000000 VND 2026-08-03"
openalpha chat --message "/profile set risk-level balanced"
openalpha chat --message "/suggest FPT"
```

Alerts are named by a six-character id (the end of the long one) in `/alert list`, in the confirmation and in every notice. `/alert disable <id>` takes that id, and lists the full ids when it matches several.

A fired price or exit alert opens with the headline and the next step. For an exit, that is the sale's `/record sell` line for you to fill in, then `/suggest` for a fresh look.

In a chat, `/transactions` shows 10 rows by default. `/portfolio` lists positions right after the warnings, then cash, profit and loss and allocation, with at most three closed trips on a phone.

`/alert create` and `/brief enable` need somewhere to send to, such as Telegram or Zalo.

- Typed in a connected channel, they deliver to that chat.
- Typed in the terminal, they go to your chat. The first configured channel wins (Telegram, then Zalo, then Zalo Personal), and `fallback_chat_id` picks the chat, or else the one paired chat.
- With no channel configured, they are refused.

They arrive only while OpenAlpha runs in the background (`openalpha start --background`).

Use natural-language chat for anything the slash grammar does not cover: bars, curated news, sector strength, foreign flow, portfolio review, track record. The agent calls the typed trading tools.

You may omit the market when a ticker resolves uniquely. If two markets claim it, the suggestion reports `ambiguous-market` and asks for the market instead of guessing. A market whose segment you switched off, and where you hold or watch nothing, is not searched for a bare ticker: `BTC` reads as the coin, and the US fund of that name needs `equity-us:BTC`. World gold is never switched off by you, so `XAUUSD` stays readable. When a bare ticker finds no price, the answer names the switched-off markets that could list it and the two ways in: type it with the market (`equity-us:AAPL`), or switch the segment on.

A ticker that is a tokenized stock (a share wrapped as a token) is not read as a crypto asset: `/suggest` answers what it is and asks for the stock's own ticker.

**HTTP** (on this machine only, with a bearer token). `openalpha start` serves a local API by default (`[api] enabled = false` turns it off) (see [`[api]`](configuration.md)).

Routes return **codes and data, never prose**: a client receives `{ code: 'suggestion.reused-same-day' }` and shows it in the reader's language. Every request acts as the one local operator, fixed at startup, so no request can pick or fake a different user. Route list: [developer page](dev/trading.md).

### Language

Every string you see comes from a translation key, in English and Vietnamese. Codes come from fixed lists, so a new value cannot exist without a translation: startup fails, and a build check fails even earlier.

Vietnamese terms are checked at build time. The dangerous mistake is not a translation that looks wrong, but one that looks fine: a `reduce` suggestion shown as *bán* tells you to sell out, when the product only suggested trimming.

### Storage

The schema starts consolidated and grows by migration. Migrations run in id order, only those not yet applied, and an applied migration never changes.

How long market data is kept is **worked out, not configured**. It is the longest evidence window any registered market declares, converted from sessions to calendar days with that market's own weekend rule, plus a 5% margin. Scopes no provider will serve again, such as a filing's accounts, are kept for five years instead.

A configured value was wrong by default, and there was no good way to judge it. A cleanup shorter than the longest evidence window would delete rows that the factor pipeline asks for again on its next run.

---

## The book

The ledger is the only source of truth. Positions, cash and NAV are all calculated from the ledger rows, never stored as balances that could drift from the entries that produced them.

A position is keyed by instrument **and venue**. The same coin at two custodians is two positions, with two cost bases and two settled quantities. A sale on one releases that venue's cost basis, not an average that includes coins held elsewhere.

`/portfolio` merges them back into one row (one exposure, one weight, one blended cost). It adds a venue line underneath only when a holding really sits on more than one venue. Cash is held per venue too; what that means is spelled out at the end of this page.

Recording a transaction updates your ledger. It never sends an order anywhere.

### The ledger

Every row has an id, the time it was first recorded, the time it was last edited, and the transaction itself. One trade is one row, edited and deleted in place. Mistyping a day means fixing that day, not adding a row to replace it.

This is a deliberate tradeoff. The book is calculated from the rows **as they stand right now**, so editing an entry recalculates every number that depends on it, including suggestions made before the edit. There is no audit trail, and `/reflect` cannot prove what the book looked like on the day a suggestion was made. Ease of fixing mistakes was chosen over that guarantee.

| Kind | Shape | Effect |
|---|---|---|
| `deposit` | amount, currency, day | cash in |
| `withdrawal` | amount, currency, day | cash out |
| `fee` | amount, currency, day | cash out |
| `loss` | amount, currency, day | cash out |
| `buy` | instrument, quantity, unit price, fee (optional), currency, day | cash out, quantity in |
| `sell` | instrument, quantity, unit price, fee (optional), currency, day | cash in, quantity out |
| `rights` | instrument, quantity, unit price, fee, currency, day | cash out, quantity in |
| `dividend` | instrument, amount, currency, day | cash in |
| `split` | instrument, signed quantity delta, day | quantity only |
| `distribution` | instrument, signed quantity delta, day | quantity only |
| `transfer` | from venue, to venue, amount, currency, fee, day | cash moves between two of your venues; net deposits do not move; the fee is charged at the source |

A share-count adjustment (`split`, `distribution`) moves no money, so it accepts no currency and no FX rate. The wrong entry is impossible to write, rather than checked after the fact.

**Every row naming an instrument names a venue.** A venue the registry does not know, or one that cannot hold the row's market, is refused. That includes splits: a venue that cannot hold the market has no position to adjust. A cash row names a venue and no instrument.

**Fees.** A `buy` or `sell` may leave its fee out. The fee is then priced with the `fees` rate you configured for that venue in `[trading.venues.<id>]`. It is never set to zero, which would understate the book forever.

- Every venue has a rate, because a broker you declare by hand must state one.
- `rights` always states its own fee, since a rights issue is not charged at the standard brokerage rate.
- A stored row always carries a fee; only what you have to type differs.

The write confirmation says which rate the fee came from, or how far a fee you typed sits from that rate.

**The quantity is asked of the venue, never worked out from a rate.** A venue marked `fee_asset = "base"` in its `fees` (OKX and Binance by default, like most crypto exchanges) takes its **buy** fee out of the coins it delivers. So an order for 3 coins credits you with fewer than 3. The row must carry what was actually credited, because the position adds `quantity` as it is, and a fee only moves cash.

That shortfall cannot be calculated from the configured rate. An order fills as maker or taker, and only the exchange knows which. A calculated quantity would be a guess stored as if it were a recorded fact. A sell is not affected: its fee comes out of the proceeds, which the cash side already records.

The venue's fee is booked as a charge only. A rebate (OKX reports one as a positive fee) books as no fee, since the book holds no negative fee. Binance prints a fill's fee on its trade rows, so a fill with no rows yet has no fee to book: it is left unbooked rather than booked as free, and `/record sync` books it once the rows appear.

When you record a trade at a venue with trading credentials, OpenAlpha looks up what that venue actually filled that day, on that side, in that instrument. If there is **exactly one** fill within 1% of the size you stated, that fill makes the row: its filled quantity net of a fee taken in coins, its average price, and its fee priced in the transaction currency. If the book already holds that fill (`/trade`, an exit that filled or `/record sync` booked it), the record is refused instead: the same trade would count twice.

In every other case the row stays as you typed it: a venue with no client, a day outside the venue's history window, no match, two fills that could both be it, or a venue that does not answer. A fee you state is never overridden; stating one is how you record a trade the exchange cannot be asked about. The confirmation tells you which of the two happened.

**`fee` vs `loss`.** Both take cash out and neither touches net deposits. But a fee is a cost of trading, while a loss is a trading result. `loss` exists for money lost on trades that closed before the book started keeping records (which a snapshot import can only state as a total), so it is not filed as a brokerage charge.

**Days.** A row's day is a trading day (`YYYY-MM-DD`), never a date and time. Two entries on the same day are ordered by id, which keeps the order you recorded them in. Settlement follows the market's own calendar: T+2 for Vietnamese equities, same day for every other market. It is worked out again whenever you edit the day.

#### Fixing an entry

`/transactions` prints a short handle beside every row. That handle is what you type back:

```text
🧾 Recent transactions
  [0f9838] 2026-06-14 Buy ACB 600 @ 22,400 VND
```

```bash
openalpha chat --message "/update 0f9838 buy VPS equity-vn:ACB 600 21900 VND 12000 2026-06-16"
openalpha chat --message "/delete 0f9838 confirm"
```

`/update` takes the handle followed by the full `/record` line: the whole transaction, not just the changed part. The reply shows the row as it was, then the confirmation.

An update must state its own quantity and fee, whereas `/record` may write `all` or leave the fee to a rate. The row you edit already carries both. Working either out again against a later book or a changed rate would move a settled figure you never retyped.

`/delete <handle>` shows the row and asks first (a button on Telegram, a line to type elsewhere). `/delete <handle> confirm` removes it straight away, for a duplicate or a trade that never happened. A script that deletes in one step must add `confirm`. Both also accept a full entry id, which is what the agent passes via `portfolio_update` or `portfolio_remove`.

The handle is the last six characters of the entry id, not the first. Ids start with a timestamp, so rows recorded in the same millisecond share their first characters. A handle that matches more than one row is refused, never guessed.

Any field can change, including the day. Backdating is not restricted.

#### What a write checks

Every insert, update and delete checks the **whole book as it will stand afterwards**, in the same transaction that writes it. That matters because an edit can break a row it never touched:

- shrinking a January buy can overdraw a February withdrawal that was affordable when you recorded it;
- moving a buy before the deposit that paid for it would have you spending money you did not have yet.

Both are refused, with the day and the shortfall named:

```text
buy on 2026-06-11 needs 13152000 available cash, book has 0
sell of 600 ACB exceeds 0 settled on 2026-06-15
```

A row dated after today, on the home region's calendar, is refused too. A trade that has not happened yet is a typo, and the book would otherwise hold it out of sight until the day came. So is a row with a figure above 1e15 (amount, price, quantity, fee or rate): no real one is that large, so it is read as a stray digit.

A price is always the full figure, such as `58400`, never the board figure (`58,40`, meaning ×1,000 VND). If you type a Vietnamese share price below 1,000 VND while the name trades above that, it is refused and you are shown the full price to send instead. An `/alert` threshold is checked the same way.

A price you type that sits ten times or more above or below the name's latest stored close on or
before its day (for VN gold, or a name with no stored close, the price it trades at now) is not saved
straight away, in every market. The reply shows both figures and asks whether you meant it, since a
gap that wide is nearly always a zero or three gone missing.

Tap "That price is right, save it", or send the same command again with `confirm` at the end, and it
is saved as typed. Nothing is held in between: ignore the question and nothing is written.

- `/record`, `/update` and `/alert create` all ask.
- Deposits, withdrawals and fees have no price to compare and are never asked about. A name with no
  price to compare, or whose price does not arrive within 3 seconds, is saved without asking.
- A trade the venue's own fill priced (`/trade`, `/record sync`, an exit that filled) is never asked
  about either. Nor is a `rights` row, whose price the issuer sets, often at par far under the market.
- The assistant is refused the same way, and has to ask you before it records the price.

`[trading.typed_prices] confirm_multiple` sets the multiple (default 10). The desktop app's ledger and
alert requests check the same way when they send `typedPrice`.

A name that `market:ticker` points at but the market's stored list does not hold is held the same way
(`/record gold-vn:ZZZ ...`, `/record equity-vn:ZZZQ ...`): a typo would otherwise book a holding no
market lists. The reply names the ticker and the market, offers the closest stored name when there is
one, and asks whether it is a real trade (delisted, newly listed, or a list not refreshed yet). Tap
"It's a real trade, save it as typed", or send the same command again with `confirm` at the end, and it is
booked as typed. Nothing is held in between.

- `/record`, `/update` and the assistant's `portfolio_record` / `portfolio_update` ask. `/update` asks only
  when it changes the instrument, so a delisted holding stays correctable (price, day).
- The check reads the stored lists only, with no network lookup. A market never refreshed, one whose
  list cannot be read, and crypto (which looks names up over the network) are not checked, and the row is
  written. A halted or delisted name still on the list is not asked about either.
- `/record sync`, `/trade` and an exit that filled never ask: the venue named that fill.
- The one `confirm` covers both questions (an unlisted name and a far price), so a far price on an
  unlisted name is not asked again.
- The desktop app's ledger asks the same way when it sends `typedPrice`: the daemon answers
  `name_unlisted` with the question, and the trade form offers "It's a real trade, save it as typed".

#### What a write confirmation says about the fee

```text
🧾 Recorded
  Entry: da6319
  Type: Buy
  Day: 07/09/2026
  Venue: VPS
  Quantity: 1,000 E1VFVN30
  Price: 35.32/E1VFVN30
  Fee: 52,980 VND
  That fee matches the 0.15% rate - correct it with /update if yours differs.
  Cash is now 64,627 VND
  E1VFVN30 at VPS is now 1,000 at an average cost of 35.37
```

The average cost includes the entry fee, so it matches the figure your broker's app shows, and every valuation and profit and loss measures against it. A round trip at the same price therefore reads as the small loss it is.

Once a holding has earned cash dividends you recorded (`/record dividend`), the cost you see is the cost after dividends, the way a Vietnamese broker shows it: what you paid with fees, less the dividends grossed back up to what the company declared. Your dividend row holds what landed after tax, so OpenAlpha divides it by one minus the market's withholding rate (5% on VN shares, `[trading.markets.<id>] dividend_tax` to change it). US shares keep the cost you paid, as US brokers do, unless you set a rate for `equity-us`. 500 shares bought at 24.036 with fees that received 475,000 VND after tax read 24.036 − 1.000 = 23.04. The suggestion report, `/portfolio`, the line after a write and the ticker card on the office page all show this figure, with what you paid beside it in the report, and measure that holding's profit and loss from it: at 24.20 the holding above reads ▲ 582,000 VND (▲ 5.05%), as your broker's app does. NAV, the book's total profit and loss and realized profit do not change: there the dividend counts once, as the cash that landed, so a holding's row and the book's total no longer add up to the same thing. A sale takes its share of the dividends along with its share of the cost, and a dividend you have not recorded does not count, since OpenAlpha only knows what is in your book. The brief counts a holding as in loss against this same cost. A dividend recorded at a venue where you hold none of that name lowers no cost, and the line after the write tells you so, in case the venue was a typo.

- A stated fee that sits far from the configured rate replaces the rate line with how far off it is, rather than being silently accepted.
- A market with no configured rate prints neither line: there is nothing to measure against, and a zero would read as agreement.

Every field is labeled here and nowhere else. A confirmation is read alone, against what you meant to store. `/transactions` keeps the unlabeled one-line row, since a field list repeated down a page cannot be scanned. Every row names its venue, cash rows included, so a deposit says where the money went.

### Two views, enforced by type

This is a structural boundary, not a permission flag.

| | Relative view | Absolute view |
|---|---|---|
| Shows | weights, percentages, return percentages | money: NAV, cash, cost basis, profit and loss |
| Reachable from | agent tools, chat | your authenticated local HTTP API and slash commands |

They are different types with different fields. An agent cannot learn your account size by accident, because no code path hands it a money-valued book.

### Valuation

A holding below the venue's minimum order size is not listed. The venue will not trade it, so the
row would describe something you can neither sell nor act on.

Its value still counts toward NAV and the allocation table, and the section says how many rows it held
back. If no source prices it any more (a delisted coin, say), it counts at what it cost and a note
says so, rather than leaving NAV blank and blocking every buy. A weight with nothing under it is what
that count explains.

Every other surface treats it the same way: the brief does not count it as a losing position or
suggest on it, `/market` and the chat assistant do not list it, it takes no slot under
`maximum_open_trades`, and on its own it does not keep a switched-off market in `/refresh`.

A valued position is either:

- **priced** - it has a price and a value;
- **unpriced** - it carries a **caveat** saying why, and no value at all.

A missing price is never rendered as zero. Zero is a claim the valuation did not make, and it matters when it is your whole position in a suspended name.

A coin held at two custodians is merged into one exposure, so it is quoted once, weighted once and converted at one rate. Sector caps, segment caps and the rebalancer all work from that merged exposure.

#### Two rates, and which currency each market settles in

A market value converts at today's rate for the market's own currency. A cost basis converts at the rate saved on the row when the trade was recorded, so an old entry keeps what it really cost you. The difference between the two is how much the currency moved on what you hold. The book reports it on its own line instead of mixing it into the price move.

The currency belongs to the market. Crypto settles in **USDT**, US stocks in **USD** and VN assets (stocks and VN gold) in **VND**, and each converts at the rate its own market trades against: `USDTVND` for coins, `USDVND` for US stocks. VN gold needs no rate.

The interbank USD rate is deliberately not used for coins. USDT is not USD, and a crypto holder cannot actually trade at the interbank rate. Measured on 2026-09-08, the two were 0.3% apart, all of it in the direction that made the book look bigger than it was.

`USDTVND` comes from the coin sources only. When they are all out there is no fallback to `USDVND`, because a silently substituted rate is worse than none. The position reads as unpriced with `valuation.fx-missing` and NAV is withheld.

A row may carry the operator's own rate instead of the market's:

- `fx <rate>` at the end of a `/record` line stores the rate you actually paid, with its source
  recorded as `operator`.
- `fx auto` takes the day's market rate on purpose. A rate dated more than 3 days from the day asked is refused, not used in its place.
- Cash rows may now also be in a currency a venue's markets are quoted in. So
  `/record deposit binance 1000 USDT 2026-08-14 fx 26600` is a valid row.
- Without `fx`, a row in a foreign currency is previewed and held for `/record confirm`, rather than
  written at a rate you never chose. `/record sync` books at the market rate and says which currencies
  it did so for.

#### Foreign cash at a venue

A deposit in a venue's quote currency, such as `/record deposit binance 1000 USDT 2026-08-14 fx 26600`, makes that venue hold USDT as its own cash balance, with an average cost in the book's currency (26.6 million VND here).

- **Which rows change it.** A USDT deposit, withdrawal, fee, loss or transfer always does. Once the
  venue holds USDT, every buy and sell priced in USDT there does too: a buy spends the USDT at its
  average cost and carries that cost into what it bought, and a sell pays back into the USDT. The
  first USDT recorded at a venue changes how later rows there are paid, a back-dated deposit included,
  so rows the venue had paid in VND before it can then be refused. To move a venue from VND to USDT,
  withdraw the VND, then deposit the USDT with `fx`.
- **The rate goes on the deposit, not the buy.** A buy, fee or transfer paid from USDT the venue
  holds takes no rate, so an `fx` on that row is refused with the reason rather than ignored. A sale
  there or a dividend is valued at that day's market rate unless you state one. The P2P rate you
  paid belongs on the USDT deposit.
- **Withdrawing locks in the currency gain.** USDT leaves at its average cost, while net deposits fall
  by what it is worth that day. Deposit 1,000 at 26,600, withdraw 1,000 at 27,000, and the realized
  P/L is +400,000 VND with the cash back at 0.
- **The two currencies never convert on their own.** A USDT row at a venue spends only that venue's
  USDT, and is refused, naming the currency and the venue, when there is not enough. A VND withdrawal,
  fee or transfer there spends only its VND, even while the venue holds USDT.
- **A sale that has not settled changes nothing spendable.** Its USDT joins the venue's USDT and its
  average cost at the sale's rate when the sale is booked, but only the USDT that has cleared can be
  spent, and the venue's VND cash is untouched until then, whatever rate the sale got.
- **The currency line reads negative right after a P2P deposit.** USDT is valued at the market USD/VND
  rate, and its cost is the P2P rate you paid, so right after a deposit at 26,600 that line reads about
  -2% while the market rate is about 26,036.
- **Where to see it.** `/portfolio` lists the USDT beside cash with its cost and today's value, and
  prints the currency gain or loss. `/reconcile` checks it against the venue's real USDT balance.


A crypto round trip, step by step, with the rate you paid recorded once, on the deposit:

1. **Deposit USDT with the rate you paid.** `/record deposit binance 1000 USDT 2026-08-14 fx 26600`.
2. **Buy with that USDT, no `fx`.** `/record buy binance crypto:BTC 0.01 60000 USDT 2026-08-14` (or `/record buy binance BTC 0.01 60000`, when BTC is listed in one market only). It
   spends the USDT at its cost; an `fx` here is refused with the reason.
3. **Sell back into USDT.** `/record sell binance crypto:BTC all 65000 USDT 2026-09-01`.
4. **Withdraw USDT with the rate you sold at.** `/record withdrawal binance 500 USDT 2026-09-20 fx 26900`
   books the gap between the two rates as realized P/L.
5. **Check** with `/portfolio`, `/transactions`, and `/reconcile` once the venue's key is set.

Already holding USDT or coins at the venue when you start the book? Record today's balance, not the
history:

- **USDT only:** one deposit of the USDT you hold, with `fx <its average cost>`, or `fx auto` if you
  do not know it (currency P/L before that day is then not counted).
- **USDT and coins:** deposit the USDT you hold plus what the coins cost, then one buy per coin at its
  current quantity, average cost and a fee of `0`. The book's USDT then matches the venue. The `0`
  fee prints a "fee differs" note, which an opening balance can ignore.

```text
/record deposit okx 1300 USDT 2026-10-16 fx auto        # 1,000 USDT held + 300 spent on BTC
/record buy okx crypto:BTC 0.005 60000 USDT 0 2026-10-16
```

`/record sync` reads fills only from the book's first row on, so it cannot book coins bought earlier.
With the venue's key set, `/reconcile` checks the result against the real balance.

#### Already holding a portfolio, without re-recording every old trade

Holding a few shares, sold a few at a loss, and don't want to retype every old trade? You don't have
to. The book needs three things: what you put in, what you hold at what cost, and what you lost on what
you sold.

```text
/record deposit vps 200000000 VND 2026-10-01                 # everything you deposited
/record buy vps equity-vn:FPT 1000 95000 VND 0 2026-10-01    # one line per name you hold
/record buy vps equity-vn:HPG 2000 26000 VND 0 2026-10-01
/record loss vps 15000000 VND 2026-10-16                     # the total lost on what you sold
```

- **Holdings:** take quantity and average cost from your broker's app, with a fee of `0`. That average
  already includes fees; leave the fee out and the book charges it again. The confirmation adds a
  "Fee is -100% off" note; ignore it.
- **Date the buys a few days back.** VN shares settle T+2, so a buy dated today cannot be sold in the
  book for two sessions.
- **Book the loss as `loss`**, not `withdrawal` or `fee`. A withdrawal reads as money you took home and
  flatters your return; a fee reads as brokerage. `loss` takes the cash out but leaves what you deposited
  alone, so `/portfolio` shows it as "Realized P/L on closed trades: ▼ -15,000,000 VND".
- **The deposit has to come first.** Every write checks the whole book, and a buy or loss with no cash
  behind it is refused.
- **Each name gets an exit plan straight away**, measured from the cost you typed. A name trading well
  below that cost may already sit under its stop, and `/portfolio` then says it "broke its stop".
  That is a prompt to review the name, not a booking error.

Then open `/portfolio` and compare its cash with your broker's balance. Here: 200 million in, less 95
million FPT, 52 million HPG and the 15 million loss, leaves 38 million. A gap usually means the loss or
an average cost is off; fix it with `/update <id>` rather than adding a row.

**Crypto works the same way**, in USDT:

```text
/record deposit binance 2000 USDT 2026-10-16 fx 26500        # all the USDT you deposited, at the rate you paid
/record buy binance crypto:BTC 0.01 60000 USDT 0 2026-10-16  # one line per coin you hold
/record buy binance crypto:ETH 0.2 2500 USDT 0 2026-10-16
/record loss binance 300 USDT 2026-10-16                     # the total lost on coins you sold
```

- **No `fx` on the loss.** The venue already holds USDT, so the loss comes out of it at the cost on your
  deposit line. Add `fx` and the book refuses it and asks you to drop it.
- **Today's date is fine**, since coins don't wait for T+2.
- A coin buy with a `0` fee prints two notes, "Fee is -100% off" and "Binance takes this fee in BTC...".
  For an opening balance ignore both, as long as the quantity matches what the exchange shows.
- **Each coin gets an exit plan straight away** (stop and take-profit), measured from the cost you
  typed. A coin that has run far from its cost can have levels well away from today's price;
  `/portfolio` shows how far.
- **Check:** the USDT in `/portfolio` should equal the exchange's. Here: 2,000 in, less 600 on BTC, 500
  on ETH and the 300 loss, leaves 600 USDT. With the venue's key set, `/reconcile` checks it for you.

If the book doesn't need to remember the old loss, skip it: deposit your current cash plus what your
holdings cost, and drop the `loss` line. Profit and loss then start from today.

Either way, the history of each name you sold is gone: `/transactions` shows one loss line. `/reflect`
is unaffected, because it scores the assistant's calls, not your trades.
#### Every mark says how it was taken

A priced position is marked either:

- `live` - its observation is later than the last settled session close on that instrument's own market calendar;
- `close` - it is that settled close.

Each market answers on its own calendar, so one book can hold both at once: VN equities closed at 14:45 Hanoi while crypto never stopped trading.

The book as a whole is `live` only when **every** priced position is live; otherwise it is `close`.

- A live book shows the clock time of its freshest price.
- A settled book names the session it was priced at.
- A mixed book reads as settled, and marks the exceptions on their own rows. The headline never claims a freshness that only some holdings have.

That is what stops a total pulled at 11am from looking like a closing value, and one pulled at midnight from looking live.

**Realized P/L** is the exception. It is cash + cost basis - net deposits, so no price goes into it, and it is shown even when NAV is not. Any deposit that is neither cash on hand nor cost in an open position was gained or lost on a trade that has closed.

Unrealized P/L is the paper move on what you still hold; realized P/L is what is settled and done. They show on separate lines.

When any holding has no price, NAV is held back and the assessment carries `portfolio.valuation-partial`.

- Checks based on weights skip themselves instead of dividing by an incomplete total.
- A buy placed through `/trade` or `order_place` is refused for the same reason.
- The exclusion and liquidity checks still run, because "you still hold something on your exclusion list" is true whatever the prices are.

### How your book has done

`/portfolio nav [1m|3m|6m|1y|all]` (default `3m`) shows how the book has done over time. It is built from one snapshot a day:

- **One snapshot a day.** After each `trading.refresh` pass the daemon values the book exactly as `/portfolio` does and keeps one row for the day; the last pass of the day wins. History starts when you upgrade. Nothing is rebuilt from the ledger, because stored VN closes are back-adjusted and ledger quantities are not.
- **Time-weighted return.** A deposit or withdrawal moves the book's value without being a gain, so it never counts as one. A deposit is taken to work from the start of its day and a withdrawal to leave at its end, so a large deposit is measured against what it joined rather than read as a return on the smaller book before it. A dividend, fee or loss stays inside the return. A day with nothing invested at all, that day's deposit included, holds the index.
- **Drops from a peak.** The deepest drop and how far below the peak you sit today, both on the same index.
- **A yardstick from your own target mix.** Each segment you gave a target earns its market's benchmark index, and cash earns nothing. A segment whose market has no benchmark is left out, and the rest are scaled back up to a whole; gold has none today. The reply names the parts.
  - If no segment you target has a benchmark, there is no yardstick, and the reply says so.
  - If an index has no prices covering the whole window (none back to the first snapshot, or none near the last), the yardstick is left out instead of being worked out from part of it.
- **Gaps.** On a day when a holding has no price, no row is written and `trading.nav_snapshot_skipped` is logged with the instruments named; any earlier row for that day stays. A day the daemon was off has no point on the chart, but the return across the gap is still exact, because deposits are read from the ledger. An empty book writes nothing.

These are your own figures. They appear only on slash commands and the loopback API (`GET /v1/portfolio/nav`), never to a model or an MCP tool.

### Health findings

The health rules produce these findings, each carrying the **subject** it is about, so two breaches of one kind read differently:

| Finding | Fires when |
|---|---|
| `segment-cap-breach` | a segment is above its ceiling |
| `etf-cap-breach` | a segment's ETFs together are above that segment's ETF ceiling |
| `segment-drift` | a segment is 5 points or more from its target |
| `position-cap-breach` | one name is above the per-position ceiling for its segment |
| `concentration` | one name is 20% or more of NAV (a fund in a segment that sets an ETF ceiling is exempt; `etf-cap-breach` covers it) |
| `sector-cap-breach` | a sector is above `maximum-sector-pct-nav` |
| `reserve-below-target` | settled cash is below `reserve-pct-nav` |
| `excluded-holding` | you still hold something on your exclusion list |
| `illiquid-position` | a position would take more than 5 sessions to exit |

An ETF never counts toward a sector weight: its source sector names the vehicle, not the basket, so the segment's ETF ceiling bounds it instead. That ceiling replaces the per-name cap for the fund, here and when a suggestion sizes one; a segment with no ETF ceiling keeps the per-name cap for its funds too.

Every finding that crosses a numeric limit names both sides of it, the weight it measured and the cap or target it breached, so you can check the sentence against the book. Both are printed at one resolution on every surface. `excluded-holding` and `illiquid-position` carry no such pair: neither breaches a number, and the second already names its own sessions.

### Profile

The profile is your policy, and the pipeline reads it rather than guessing.

```bash
openalpha chat --message "/profile show"
openalpha chat --message "/profile set risk-level balanced"
openalpha chat --message "/profile reset"
```

`/profile set` takes one field name and one value. Each write is a single atomic update of your profile. If two chats edit at once, the last edit wins and neither is rejected.

**Settable fields:**

- `risk-level`, `risk-capacity`, `risk-willingness`, `goal`
- `maximum-sector-pct-nav` - the most of your total assets one sector may take
- `reserve-pct-nav` - the cash you always keep. The cash target never sits below it: raising the reserve past the cash target lifts the target to it and shrinks the other segments in proportion; hand-set targets stay, and the change is refused if they no longer fit. A cash target you name below the reserve is refused too. Lowering the reserve leaves the cash target where it is; `/profile reset` re-seeds it
- `regime-scale` - the most of a planned buy that is used each time (0.75 uses 75%); a defensive market can lower it further
- `risk-per-trade-pct-nav` - the most one new buy may lose at its stop-loss
- `maximum-open-risk-pct-nav` - the most every holding may lose together at their stops
- `entry-tranche-pct` - the share of a new buy placed first (0.5 by default)
- `take-profit-tranche-pct` - the share sold at the first target and in a reduce (a third by default); 1 sells the whole position there

Both fields take 0.2 to 1.

**Segment policy** has its own forms:

- `horizon <segment> <short|long>`
- `segment-target`, `segment-cap` and `position-cap`, each taking a segment and a fraction
- `/profile enable|disable <segment>` turns a segment on or off. `/profile` and `/portfolio` list the segments that are off with the name each one takes, and the command that switches one on

A segment no venue trades stays off, and enabling it is refused. Today that is world gold, kept for its price and for the `gold-vn` premium.

- `/suggest` on one of its names still gives the factor read and levels, as a hold with the reason `reference-only`, and runs no debate.
- The usage text of `/profile`, `/record` and `/rebalance` leaves it out.
- `/overview` prints its macro read without the line on how much of a planned buy to spend, since nothing is bought there.

A segment with a 0% target opens nothing new. The conservative level ships crypto that way: `/suggest` on a coin you do not hold answers a hold with the reason `segment-target-zero`, while names you already hold keep their exits and trims. Give the segment a share with `segment-target` to buy into it again.

`maximum-open-risk-pct-nav` bounds what every held name may lose at its planned stop together. A new buy is sized into the room left under it, and a held name with no planned stop is reported rather than counted as safe.

`risk-level` and the pair `risk-capacity`/`risk-willingness` are **mutually exclusive**. The level is the shortcut, and the pair is what it is worked out from. A write that sends both is rejected. The `profile_update` tool builds that rule into its own schema, so the model is told to try again before you are ever asked to approve a write that would fail.

**Units.** Profile policy fields are **fractions** (`0.25`), while every weight shown in a view is a **percentage** (`25`). The suffix `pct-nav` means a share of NAV, your total assets, and appears on both.

Risk level sets the defaults, and bounds limit what you may set. A per-trade risk of 40% of NAV is rejected, not accepted and then quietly ignored. The refusal names the field you typed and the range it allows.

Changing the risk level resets the caps to the new level's defaults, but two things you set yourself stay: a segment's target and a segment's ETF core. A core above the new ETF cap is held at the cap, and goes back to your number once the cap widens again. Turning a segment off and on keeps them too. `/profile reset` clears both.

Every screen whose numbers your profile shaped names the profile once, in the last line of its headline: `/portfolio`, `/rebalance` and a stored suggestion. The stamp only says which profile it was (risk, horizon, goal, plus a marker when nothing was saved), because every limit is already printed where it applies.

A stored suggestion carries the stamp it was sized under. Viewing it again shows the policy its numbers came from, not the one in force when you look. `/reflect` carries no stamp for the same reason: each of its rows was sized under whatever applied on its own day.

### Advice

Advice is either **ready** (segment allocation, per-position rebalance, a cash segment posture and weak holdings) or **unavailable**, with one of four reasons:

| Reason | Meaning |
|---|---|
| `zero-nav` | there is nothing to allocate |
| `incomplete-valuation` | at least one holding could not be priced |
| `insufficient-policy-input` | a held instrument has no screening data |
| `unresolved-names` | a ticker you named does not match a registered market |

An unavailable answer still carries the findings, because "you are over your sector cap" stays true when one holding is unpriced.

A segment the plan could not fund to target raises one caveat naming that segment. Each segment gets its own slice of the deployable pool, so a plan-wide shortfall would otherwise blame a neighbor's exhausted budget on whichever name sat below target.

When the cap that stopped it is shared (the segment's ETF cap or a sector cap), the caveat names that
cap and says that only names outside it fill the segment. The plan offers names from the screen that
cap does not reach, leaving out the sectors already in the plan when a sector cap is what bound. When
the board has none, the cap's own line stands alone.

A sale the plan wants but cannot place is named too, rather than leaving a name over its limit with no
order beside it. There are two reasons this happens:

- too little of the holding has settled (T+2); or
- the name trades too thinly to sell an order's worth in a session. Then trimming it by hand, bit by
  bit, is the way out.

The deployment ceiling that gets printed is the whole book's, not one segment's. The pool is split by profile target weight and each slice is held to its own segment's macro read, so a defensive segment beside a neutral one produces a blend that matches neither. Every screen that prints the figure also states the market state of each segment behind it.

**`/rebalance` and `/suggest` size the same name against different things, and both answers are correct.**

- The plan takes the gap to target and holds it to the segment budget, the per-name cap and the board lot. The budget pays the buy fee as well, so a plan that spends it all still leaves the reserve whole.
- The suggestion takes the tightest of its own ceilings and scales it by the tightest of confidence, the trader's intent and the market state (never their product).

So a name the plan lists may be one the suggestion declines that day. The plan says so where it lists a buy. It does not run the debate, so it costs nothing in model calls.

On a dealer board (VN gold), a buy is sized at the shop's sell price and a sale at its buy price, the side each one really fills at. If the live board cannot be read, a gold name you hold keeps its book price on both sides, so its sale is still planned.

When you hold foreign cash, the settled-cash line carries a short note: it counts that cash at what you paid for it while the segment table marks it at today's rate, so the two figures differ a little. The note is left out when the difference rounds away.

A gap the plan cannot close in one lot is stated plainly, instead of being left to look as if it is closing, but only while you can act on it. Once the gap is smaller than the sentence can print, the name is at target for every practical purpose. A note saying it sits `0%` off would read as the plan arguing with itself.

There is one verdict the plan does not step around. If a held name's newest stored verdict is a `reduce` on evidence, it gets no increase, however far under target it sits. The plan names it instead of quietly leaving the row out.

A sale under one of the plan's own reasons (`over-target`, `weak-signal`, `over-cap`) is not that verdict. It is this plan's own rule saved back to the store, so obeying it would let the plan block itself. Nothing else about the plan changes: the segment's unfilled gap stays unfilled and is reported as cash.

A name that has run past its cap is sold back, even when its score is neutral and its segment has not
drifted.

- **Per name.** Once a holding's weight passes its per-name cap (or a fund's cap) by more than the
  5/25 band, the plan sells it back to the cap. A 10% cap acts at 12.5% and sells back to 10%, and the
  next run at 10.3% places no order.
- **Per sector.** A sector past its cap gives the excess back from its weakest names first. A
  weak-scored name it reaches is sold whole (one on your exclusion list is only cut back like the
  rest). When those sales alone bring the sector back inside its band, the other names keep their
  weight, as the next run would leave them. Funds are left out of it, and so are names in a segment
  with a 0% target, since those are sold whole anyway.
- **Per segment's funds.** A segment's ETFs count together against its ETF cap. Past the cap plus the
  5/25 band, the plan gives the excess back from the weakest funds first and the core fund last, and
  never below the core floor. One on your exclusion list is cut like the rest, and a segment with a 0%
  target is skipped, since its funds are sold whole anyway.
- **How much.** The sale goes to the cap, at most one board lot past it, and in one step. The settled
  quantity and the name's turnover still limit what sells in a day. A name that traded nothing in the
  window has a turnover of zero: it is sized to nothing, and the plan for every other name goes on.
- **Odd lots.** Every sale is in whole board lots. A weak name sold "whole" can leave an odd remainder
  under one lot (on the VN board, 1-99 shares). The plan that sells the rest shows no "keep watching"
  note for the name; sell the remainder by hand in the odd-lot session.

The row reads "above your profile's per-name cap of 10% - trimmed to fit the cap, not for a weak score"
and sits under what to do first. It never closes the name to `/rebalance`.

A name on your exclusion list is sold back too: the list stops new buys, while the cap limits risk. To
keep a concentrated name on purpose, raise the cap with `/profile`.

A fund is never sold for a weak score. A bearish read on an index is a view on the whole market, and the segment's weight and market state already handle that. So a held ETF scoring under the hold line keeps its weight. The drift rule can still trim it, and a cap can still sell it back. The one exception is a fund held in a segment whose ETF cap is 0: `/rebalance` sells it back out whatever its score, because the segment takes no ETFs.

The segment's ETF core stays with the fund you already hold until another one outscores it by 0.15. Funds on overlapping indices move almost together, so a small lead is not worth paying fees and tax on a round trip.

With no names, `/rebalance` sizes your holdings plus the saved watchlist. Naming tickers sizes exactly those.

Each order line states the amount in the book's base currency and the price in the market's own quote currency (what the venue takes). So a board-scaled market prints its points with no currency, while a coin prints its own. A price uses the decimals its currency really has: VND, JPY and KRW have no smaller unit, so a dong price prints as a whole number.

```bash
openalpha chat --message "/portfolio"
openalpha chat --message "/rebalance"
openalpha chat --message "/rebalance FPT MWG"
openalpha chat --message "Show my valued portfolio and its risk findings."
```

### Surfaces of the book

| Surface | Reach |
|---|---|
| Tools | `portfolio_view` `portfolio_history` `portfolio_review` `portfolio_rebalance` `portfolio_record` `portfolio_update` `portfolio_remove` `watchlist_update` `profile_view` `profile_update` `profile_segment` |
| Slash | `/record` `/update` `/delete` `/transactions` `/portfolio` `/portfolio nav` `/profile` `/watchlist` `/rebalance` `/reconcile` |
| Terminal chat | The same slash commands plus natural-language tool use |
| HTTP | `GET /v1/portfolio` `GET /v1/portfolio/nav` `GET /v1/profile` `POST /v1/profile` |

Terminal chat and channels share one slash-command registry, so a transaction syntax or profile field cannot drift between them.

A fill placed through `/trade` or `order_place` is written to the ledger the same way a manual `/record` is. The book stays one calculation over one set of rows, and a position opened at the exchange looks the same as one typed in by hand. A sell written by a triggered exit names which leg filled (`stopped out` / `target hit`); a sale you make yourself names none.

When a resting stop or take-profit fills at the exchange, the next pass over resting exits (every 60 seconds) books the sale and sends one notice naming which exit filled, the venue, the quantity and the price, and that the ledger holds it. An app on the API sees the same fill once. A sale that `/record sync` booked first sends nothing. A `/trade cancel` that finds the exit already filled books the sale the same way and sends the same notice.

**`/record sync <venue>`** is the third way those rows are created, and it takes the same path. It differs only in how it selects: it asks the venue what it filled, then books what the book has no row for. Validation, calculation and confirmation are shared.

A limit order that filled only partly before you canceled it is now synced for the part that filled.

- A fill is matched by the venue's own order id (`<venue>:<orderId>`, the key `/trade` books its own fills under too), and by the figures themselves against a row you typed by hand. A fill is left alone when it matches a hand-typed row that no fill has claimed yet, on venue, instrument, day, side and quantity. Each typed row absorbs at most one fill.
- Each fill's market is resolved against the markets that venue holds, and no others. When no detector can be reached, the venue's own listing answers instead, read at most once per run, and only when exactly one of the venue's markets could claim the ticker. A ticker no market lists, or one that two claim, is skipped rather than guessed.
- Fills are booked oldest first across instruments. A name the book could take only part of is not taken at all: if a sync fails or is canceled part way, it takes back what it had booked of any name it had not finished, so it never leaves a half-booked position. Rows an earlier run left behind are yours to delete.

Allocation has no surface of its own: `portfolio_rebalance` and `/rebalance` report segment targets and per-name changes as one plain-language plan.

#### On the office page

The Portfolio tab of the [office page](operations.md#the-office-page) writes the same rows as `/record`, `/update` and `/delete`, through the same checks, and never sends an order.

- **Every kind of row.** The record form has three buttons, Buy, Sell and Other, and opens on Buy or Sell; "Other" opens a menu of dividend (the amount received, in the market's currency), distribution (the shares received), split (shares added, negative for a reverse split), rights (with the purchase price; an empty fee is recorded as 0), transfer (between two of your venues; the same venue on both sides is refused before anything is sent), deposit, withdrawal, fee and loss (money lost before you kept the ledger). A share change shows what the holding will be once recorded. History lists every kind, with a filter, and every row can be edited or deleted, with undo. The date opens on your home market's trading day, the same day the CLI and chat propose (the UTC day when the home market trades around the clock).
- **What the book has made.** Portfolio > Performance lists, in the book's currency, what you put in net of withdrawals, the realized profit or loss, the dividends inside it, the trading fees still in what you hold, and the total against what you put in, with its percent. The figures are the ones `/portfolio` prints; it does not print the dividends as a line of their own. Realized profit or loss shows even while a holding has no price, and the fees and the total wait for the total assets.
- **The rate you paid.** When a row is in a currency other than the book's and a rate applies, such as a USDT deposit on a VND book or a buy at a venue holding no USDT, a Rate field appears, filled with that day's market rate; change it to the rate you actually paid. It cannot be left empty, so the page never saves such a row at a rate you did not see. A row paid from USDT the venue already holds (a buy, a transfer, a fee) shows no rate field. If the day's rate cannot be read, the form says so, offers Retry and does not save yet. Editing a row keeps its booked rate.
- **Check against venues.** History > Check against venues reads each venue that has a key, as `/reconcile` does: a match, or how much more or less the venue holds than the ledger, with a button that opens the record form filled with the difference (the price is left for you). A venue with no key names its variables and links to Settings > Exchanges; one that cannot read balances, or does not answer, says so. "Sync fills from <venue>" does what `/record sync` does: it reads the filled orders and books the ones the ledger lacks, and places no order. If the answer is slow, the page reads the ledger again rather than sending the sync twice.
- **Orders.** Where a venue can place orders and `[api] orders` is on, Portfolio has an *Orders* tab.
  - An order you staged in chat with `/trade` waits there for "Place on <venue>" (asked once; the
    button stays off until the exchange answers, and nothing is sent twice) or "Don't place".
  - If no answer comes in time, the page says it cannot tell whether the order went out and reads the
    list again. So check it before staging another.
  - Below are the exits resting at the exchange, each with Cancel exit after a confirm; the positions
    nothing protects; the fills the exchange took that the ledger could not book yet (Sync fills books
    them); and "Allow buying", the same switch as `/trade halt`.
  - Setting or moving an exit stays `/trade exit` in chat.

### Venues, and the one thing this book does not do

A venue is where the assets actually sit (OKX, Binance, VPS) and every row with an instrument names one. Some venues have an exchange client and can be ordered on. A venue you trade by hand has none and is only ever recorded against. Both hold positions the same way.

**Binance lists trades coin by coin.** `/record sync binance` reads the coins your book has recorded there plus every coin the account holds now, and says so at the end of the reply. A trade you opened and closed on a coin you never recorded will not be found, so record that one by hand. The per-order trade reads are paced, so a long book does not spend the exchange's request weight in a burst.

Coins you park in Binance Simple Earn leave the spot balance and show up as `LD<coin>`. `/reconcile` then shows the coin short and, say, `LDBTC` unclaimed, side by side. That is the same coins in two places, not a loss.

Every cash row names its custodian, and a buy is capped by the cash at the venue routing would send it to. `/portfolio` splits the cash line once more than one venue holds any, and a `transfer` row moves money between venues without touching net deposits.

**Assets cannot move between venues.** The only way left to express it is a sale and a purchase, which fabricates a realized gain and two fees that were never charged. A book whose assets have moved is wrong, and you correct it by editing rows.

---

## Orders

**Start on a demo account.** The order path has been checked statically, not yet against a live OKX or Binance account. Work through this page on an OKX demo or Binance Demo Trading book, including the checks in step 9, before you use live keys.

`/trade` and the `order_place` tool place spot orders on **OKX** or **Binance**: market and limit, buy and sell, with an optional take-profit/stop-loss on a buy. Every order is capped before you are asked, approved by you before it goes out, and mirrored into the ledger when it fills.

### 1. Get a demo key

Demo trading is a mode inside your normal OKX account, and **its keys are separate from live ones**. A live key with the demo header fails auth, and so does a demo key without it.

1. Log in to OKX, then **Trade**, then **Demo Trading**.
2. While in demo mode: **User / Personal Center**, then **Demo Trading API**.
3. **Apply for Demo Trading V5 API**.

A key created anywhere else is a live key. If step 5 returns an auth error, suspect this before you suspect the signature.

#### Binance

Binance's practice account is **Demo Trading**, and its keys are separate from live ones too. Log in, open **Demo Trading**, and create the key on its **API Key Management** page. A live key sent to the demo host fails auth, and so does the reverse.

For a live key, tick **Enable Reading** and **Enable Spot & Margin Trading** only, never **Enable Withdrawals**, and restrict it to your server's IP. `openalpha doctor venues --online` reads the key's permissions and warns on each one that is wider than that.

### 2. Configure

```toml
[trading.orders]
maximum_stake_quote = 200      # cap the notional while testing
maximum_open_trades = 3

[trading.venues.okx]
simulated = true                 # sends x-simulated-trading: 1
fees = { buy = 0.0008, sell = 0.0008, fee_asset = "base" }   # fractions of notional, not percents
```

```bash
openalpha key set OKX_API_KEY
openalpha key set OKX_API_SECRET
openalpha key set OKX_API_PASSPHRASE
```

For Binance:

```toml
[trading.venues.binance]
simulated = true                 # every call goes to demo-api.binance.com
```

```bash
openalpha key set BINANCE_API_KEY
openalpha key set BINANCE_API_SECRET
```

With keys for both exchanges, name the venue on every buy: `/trade spot binance:BTC buy 0.001 sl 100000`.

You can rename the variables in `credentials` under `[trading.venues.okx]`, and each also works with an `OPENALPHA_` prefix. `simulated` is not a dry run: OpenAlpha signs, submits and polls a real API, and OKX runs the order against its demo book. Nothing fabricates a fill locally.

### 3. Confirm it registered

A venue has an exchange client only when its credentials resolve. For OKX that means all three. Without them OKX is still a venue you record trades against; it just has nothing to place through. `/trade` is always a command. Type it with no arguments and read the reply:

- **what is outstanding, or "Nothing staged, no exit placed through OpenAlpha, and nothing the exchange took that your book is missing."** - registered, you are ready. `/trade help` prints the usage line;
- **"I can't place orders yet: no exchange has an API key."** - credentials did not resolve. The reply names the variables each exchange is missing, and the boot log says the same: `trading.order_credentials_missing` names the exact variables it looked for.

The `order_place` and `order_exits` tools follow the same gate, so an install that never configures an exchange has no order surface at all.

**Approval.** `order_place` asks you on every call and offers no remembered decision. It refuses
outright when the run's approval mode is `bypass`, unless `[trading.orders] allow_unattended` is set.

- A take-profit or stop-loss rides a buy only: `order_place` refuses one on a sell, as `/trade` does.
- Orders are sized and checked against a live price only. When the exchange reading is a stored close
  or a stale print, the order is held back with a plain note to try again.
- A buy that would take a holding, sector or segment past its cap is refused there too, and the agent
  tells you which. Place it with `/trade`, which shows the breach before you confirm.
- A buy of an ETF into a segment whose ETF share cannot be measured (a holding there has no resolved
  kind) counts as a breach of any ETF ceiling the segment declares. The caps cannot be checked, so it
  is not waved through.
- A buy into a segment you have switched off (both its caps are 0) is a breach too: `/trade` shows it and
  `order_place` refuses it. A segment with no caps recorded at all is not switched off.
- An ETF cap of 0 keeps ETFs out of that segment: buying one there is a breach the same way, and a fund you already hold there is sold back out by `/rebalance`, while
  ordinary shares in the segment are unaffected.

With a saved profile, a buy is refused while any holding in the book has no price (`order.book_unpriced`), on `/trade` and `order_place` alike. Without a price for every holding there is no total, so no position, segment or ETF cap can be measured, and an order that skipped them would clear them all. `/portfolio` names the holding; `/refresh` its market to load a price, then place the order again. A sell, and a buy with no saved profile, are not held back.

When an order is refused for size (a sale larger than what has settled, or than what a resting exit has frozen), the figure appears in your `/trade` reply but never in what an agent reads.

**Safety against double placing and crashes:**

- Each staged order has its own token, claimed before the exchange is reached. A token already used, placed or expired is refused, so a bare `/trade confirm` can never place the same order twice. An order that already carries an order id or a failure is never listed as waiting for `/trade confirm`.
- Before an order leaves, an in-flight marker is written. If the process dies while the exchange holds the order, the marker survives, `/trade reconcile` lists it, and the caps count it until it is settled. An order that cannot be recorded this way is not sent. Every later outcome replaces the marker.
- `/trade` books its fill under the venue's own order id, the same key `/record sync` uses, and dates the row by the session the fill traded in rather than the moment you confirmed. Whichever of the two writes second finds the row already there, inside the ledger's write lock, and books nothing, so the cash is debited once even when both run at the same moment. If `/record sync` booked the fill while `/trade` was still waiting on it, `/trade` adopts that row.
- A run canceled after the exchange took an order still marks it for `/trade reconcile` and, for an order left resting, tries to cancel it.
- The ledger write that follows a fill runs under a short bound of its own, so canceling the run no longer stops it once it has started. A run canceled before it (while the fill's fee is still being priced), or a write that does not finish inside that bound, leaves an unrecorded row with the reason `order.mirror_aborted`, still charged against the caps and listed by `/trade reconcile`. The exit placed after a booked buy has its own bound too, so a run canceled after the fill still leaves the position its stop.

`/trade reconcile` also asks each venue that rests exits what it holds under a client id this setup
minted, and lists any with no live row. The exit check reads rows alone, so such an exit (a crash
between the exchange taking it and the row landing, or anything older) is never checked or trailed.

- It only reports. `/trade cancel` cannot reach it, so cancel it in the exchange app if unwanted, and
  leave one that is protecting a position.
- A venue that could not be read is named rather than skipped.
- `POST /v1/trade/reconcile` returns the same two lists (`orphanExits` and `unreadExitVenues`).

A `/trade exit` seeds the exit's client id from the request, so a Telegram message redelivered after a crash finds the exit it already placed. The CLI and the app mint a fresh id per command. `POST /v1/trade/exits` takes an `Idempotency-Key` header for a client that retries: the same key finds the exit the first call placed, and a call without one is its own request.

A venue that answers 418 or 429 surfaces as `order.rate_limited` and is not retried. Replaying inside the retry window only deepens the ban.

`order_exits` is the read beside it: whether each position has a take-profit/stop-loss standing at its exchange, as a share of the position, never a quantity (the line `portfolio_view` already draws). Without it a model can see a holding but not whether a stop stands under it, and would advise a trim as though the downside were open.

### 4. Fund the book first

The cash cap calculates available cash from the ledger rows, so a first buy on an empty book is refused, correctly, and the refusal names the remedy:

```text
/record deposit okx 1000 USDT 2026-09-07
```

This is bookkeeping, not a transfer. It tells the ledger what you hold so the book can fund what you place. Skip it and every buy is refused for cash.

### 5. Place one

```text
/trade spot BTC buy 0.001 sl 100000
/trade spot BTC buy 0.001 limit 109000 sl 100000
/trade spot okx:BTC buy 0.001 limit 109000 tp 120000 sl 100000
```

- The ticker is the **base asset alone**: `BTC`, never `BTC/USDT`. The pair is built for you.
- The quantity is always in **base units**: `0.001` means 0.001 BTC, not 0.001 USDT's worth.
- `tp`/`sl` ride a buy only, since a sell is itself the exit.
- Each label (`limit`, `tp`, `sl`, and `qty` on `/trade exit`) may appear once. A repeated one is refused with the usage line rather than keeping the last.
- A buy needs `sl` by default. Set `require_stop_loss = false` under `[trading.orders]` to allow one without.

The `venue:` prefix is optional and only needed when more than one venue could answer. Routing picks the single venue that can fill the order, narrows a sell to the venues actually holding a sellable parcel, and refuses anything else with the candidates named. It never picks one for you, because a real-money order must not depend on a default nobody re-reads. The prefix also decides which instrument the ticker means: `okx:SUI` looks `SUI` up among the markets OKX serves only, so a coin that shares its symbol with a stored stock or fund is read as the coin, even with the crypto segment switched off (a buy is then refused by that segment's zero ceiling, not as an unknown name). `/trade exit` and `/trade cancel` read the prefix the same way, and a staged order is confirmed against the venue it was routed to. A sell is refused above what is settled and not guarded at the routed venue:

- above the settled parcel: `order.sell_unsettled`;
- above the sellable share, where a resting exit has frozen coins at the exchange: `order.sell_guarded`.

Staging places nothing. It prices the order, rounds it to the exchange's lot and tick, runs the caps, and prints an approval prompt carrying a token. The prompt includes an **estimated fee** from the routed venue's `fees` rate, so what the order will cost is on the prompt you approve, not only on the receipt. Quote the token back to place:

```text
/trade confirm <token>
```

The token is good for **five minutes**, is single-use, and is checked against a stored intent, so an invented one places nothing.

Quote, drift and caps are re-run at confirm against a fresh quote, so a market that moved while you were reading is refused rather than filled at a price nobody checked. A limit order is held to the live quote and a market order to the quote it was staged at, both within `maximum_price_drift`.

The cash cap counts the buy fee the routed venue's `fees` rate bills (a fee taken in the coin you buy adds nothing). On a market order it also adds the same drift again as room for the fill, so a buy sized to all the cash is refused rather than filled at the exchange and then unbookable. The cash it measures is the cash the ledger would spend: a buy in a currency the venue holds as its own cash (see "Foreign cash at a venue") is covered by that cash alone, and a buy in the book's currency by the venue's book-currency cash, without its foreign cash. The refusal states the cash and the need in the currency that was measured: the order's own for the first, the book's for the second. A sell is checked again at confirm against the quantity still free.

To remove a resting take-profit/stop-loss:

```text
/trade cancel BTC
/trade cancel okx:BTC
```

Name the venue when two of them hold a resting exit on the same instrument. That is refused rather than guessed, since canceling either silently would leave the other resting behind a message saying it is gone. Two exits at one venue are not ambiguous: both are canceled, so nothing is left resting there. After the cancel, each exit is read back from the venue: one that had already sold before the cancel reached it is booked as a sale in the ledger and the reply says so, instead of reporting a cancel. If the read fails the exit stays listed, the reply says so, and running the cancel again (or the background check) settles it.

### 6. Guard a position you already hold

`/trade spot ... tp ... sl ...` attaches an exit to the buy that opens a position. To set one on a position that is already open, or to move the one that is there, name it on its own:

```text
/trade exit BTC sl 100000
/trade exit BTC tp 120000 sl 100000
/trade exit okx:BTC tp 125000 sl 105000
/trade exit BTC qty 0.5 sl 100000
```

The size defaults to the position the **book** says you hold at that venue, rounded to the exchange lot. `qty` covers part of it instead. Anything above what the venue holds is refused rather than trimmed: on OKX a resting spot trigger freezes nothing, so one sized past the balance is accepted now and quietly under-fills when it fires. Binance locks the coins behind a resting exit, so an oversized one is refused on the spot.

A partial exit says what it leaves behind, on the receipt and again in `/trade`, because nothing else will: half a position with a stop under it is not a guarded position.

There is one exit per instrument per venue, whatever size it covers. A second would have no name you could amend it by, and every guard here reads the single row. Scaling out across two different triggers is not something this command expresses.

This command can never leave you with less protection than you had. There are three outcomes and no fourth:

- **nothing resting** - the exit is placed;
- **one resting with the same two sides** - it is moved in place, size included, with no moment where the position is unguarded;
- **anything else** - refused, naming `/trade cancel`.

The third case is a stop-only exit you now want paired with a take-profit, or two exits resting on one instrument at one venue. Both are a deliberate two-step: cancel, then set the pair. The command will not take down protection on your behalf, and no flag makes it.

Because it cannot spend cash, cannot open a position and cannot reduce protection, it places directly, with no confirmation token. A pair that would fire the moment it is placed is refused before anything reaches the exchange.

This is also the answer to the divergence warning: when the reconcile tick logs `order.exit_diverged`, a resting exit covers more than the book says you hold. Running `/trade exit` re-sizes it to the position.

**A stop you set in the OKX app counts.** `/portfolio` asks OKX for live sell orders with a stop leg (TP/SL, OCO and trailing stops), so a position you protected in the app does not read "no stop placed". When the plan raises a stop on such a position, the notice tells you to move it in the app rather than suggesting `/trade exit`, which would place a second one beside it. A stop that guards only part of the position does not count as protecting all of it. If OKX can't be read, the line is left out rather than guessed, and so is a name held at two venues when either one can't be read. A plain trigger order is not counted: without the price beside it, a sell trigger can't be told from a take-profit.

**On Binance an exit can't be moved.** Binance has no way to change a resting stop, so a second `/trade exit` on a name that already rests one there is refused with `order.exit_not_amendable`, and the reply says what to do:

```text
/trade cancel binance:BTC
/trade exit binance:BTC tp 125000 sl 105000
```

Nothing protects the position between those two lines. Run them back to back.

**A plan that trails rests only its stop.** A plan that sells part of the position at its target and lets the rest run is scored that way, so only the stop should rest on the exchange: a take-profit set to the plan's target would sell the whole position there. When the target alert arrives, sell that part yourself and keep a stop on the rest:

- **OKX:** the resting exit holds the coins behind it, so a sale comes after it shrinks. First `/trade exit <ticker> qty <quantity> sl <price>` amends it in place to the part you keep, then sell the take-profit part.
- **Binance:** an exit cannot be amended and the coins behind it are locked, so run `/trade cancel <ticker>`, sell the part, then `/trade exit <ticker> sl <price>` on the rest. Nothing protects the position between the steps, so run them back to back.
- **A hand-traded venue (VN shares, VN gold):** sell the part in the app of the place you trade with.

### What each venue can do

A venue declares what its API can do, and a venue that cannot do something fails at boot, not at first use.

- A venue that accepts no orders (one you trade by hand) cannot rest an exit. Setting or moving an exit on one is refused with `order.exit_unsupported`, and the position stays guarded by alerts alone. An entry there still books, and its receipt leads with the unprotected position.
- **OKX** can move a resting exit in place. **Binance** rests exits but cannot move them (above).
- Where a venue can list its fills, `/record` can take a trade's figures from it and `/record sync` works. Binance lists them per coin, so it reads only the coins the book and the account name, and the sync says so.
- Where a venue can report balances, `/reconcile` holds the book against the custodian.

### 7. See what is outstanding

A bare `/trade` answers one question, what is live right now, in sections. Any section is absent when empty, and one line heads them all when buying is switched off:

- **Buying is off since ...** - present only after `/trade halt`, and first because it changes what every other line means.
- **Waiting for your confirmation** - every staged order still inside its five-minute window, each with the token that places it.
- **Resting exits** - what stands at a venue, with its triggers.
- **No stop is guarding these** - positions at a venue you can place at, with less stop under them than the book says you hold (a take-profit alone does not count), each naming the command that fixes it; where a take-profit rests alone, that is `/trade cancel` first, since `/trade exit` will not add a stop beside it. On OKX a stop set in the exchange's own app counts up to its size, so a stop smaller than the holding still lists the rest.
- **Placed at the exchange, missing from your book** - the reconcile list, with its remedy.

The only venue it asks is OKX, for the stops you set in its app, and when OKX does not answer it answers without them. A status that needs every exchange up goes blank exactly when you most need to know what is standing out there. A bare `/trade confirm` reads only the book to find the one waiting order.

`/trade confirm` with no token places the one order waiting. With two or more it refuses and lists both, the same way routing refuses a venue it would have to pick between.

#### Two venues in one market

Routing narrows to exactly one venue or refuses. If a second venue both serves the market and takes orders, every buy without a venue name becomes ambiguous:

```text
/trade spot BTC buy 1 sl 100000       -> order.venue_ambiguous, naming both
/trade spot okx:BTC buy 1 sl 100000   -> routed
```

A sell needs no qualifier: it narrows to the venues that actually hold the position, and only a name held at both is ambiguous.

A venue you trade by hand takes no orders, so routing never sees it and `/trade` is unaffected. Its catalog is still read, exactly as for a venue with credentials.

### 8. One write goes out at a time

Every write to an exchange (a confirm, an exit, a cancel) runs one at a time. That closes two races of the same shape, *read the state, decide, then act*:

- The caps are whole-book: spendable cash and the open-trade count. Two confirms running together would each measure a book the other has not written to, and both clear a ceiling only one may.
- Two `/trade exit` calls running together would each read *nothing resting* and place, leaving the second exit the conflict guard exists to prevent.

The caps are read **again** inside that window, and so are the saved profile's position, segment and ETF ceilings. The staged order keeps the ceilings its prompt named, each with the figure it showed. A ceiling it named passes as the order you confirmed only while it has not grown past that figure plus a small margin; one crossed since you looked (another fill, a price jump), or one that has deepened, refuses it, even if the confirm measures it first. An order staged before this was kept counts as having named none. The margin is 0.05% of the portfolio, for price moves between the two; it never applies to a cap of 0 or to an ETF share that could not be measured. An order the book no longer allows is refused with `order.book_moved`, which says in your language what changed since you looked and which limit it crossed, rather than trimmed, because the size and the levels are what you said yes to. A holding that lost its price in the meantime refuses the buy with `order.book_unpriced`. Buys that reached the exchange but never reached your book (listed under *Placed at the exchange, missing from your book*) count toward the position ceiling of the same name and the segment ceiling of the same segment until they are settled.

### 9. Verify, in this order

Each step is a distinct failure this design exists to prevent. The early ones stop you diagnosing a signature bug with money moving.

- [ ] **Missing credential** - unset one variable: the log names it, `/trade` answers "I can't place orders yet", the daemon still starts.
- [ ] **Signing** - reaching a prompt at all proves the timestamp, digest, signed path and body are right. They fail identically, so isolate this first.
- [ ] **Confirm within five minutes**, same chat, same user - it places, rather than silently doing nothing.
- [ ] **Base-unit sizing** - a market buy of `0.001 BTC` fills about 0.001 BTC. Read the receipt, not the request.
- [ ] **Rest and cancel** - a limit far from the market rests, then is canceled at the poll cap (about 20s).
- [ ] **Partial fill** - one near the market that half-fills keeps polling rather than booking the half.
- [ ] **Exit round trip** - the receipt shows both legs, one live OCO at OKX. Move the demo price through the take-profit and the next reconcile tick (about 60s) books the exit. **Run it twice: one ledger row, not two.**
- [ ] **Exit on a held position** - with a position open and no exit resting, `/trade exit <ticker> sl <price>` places one OCO leg at OKX and the receipt names the covered quantity.
- [ ] **Moving an exit** - run it again with a different `sl`: OKX reports the same algo order id with the new trigger, not a second algo order. This path is built from OKX's published parameter list, so check it here before trusting it.
- [ ] **A refused amendment keeps the old exit** - send an `sl` the venue rejects (above the last price): the amendment fails and the original exit is still live at OKX.
- [ ] **Leg-shape refusal** - with a stop-only exit resting, `/trade exit <ticker> tp <price> sl <price>` refuses and names the cancel, leaving the stop untouched.
- [ ] **Re-size after a manual sale** - `/record sell` part of the position, then `/trade exit`: the resting exit's size drops to what the book now holds.
- [ ] **Partial coverage** - `/trade exit <ticker> qty <half> sl <price>`: the receipt names what it leaves unguarded, and bare `/trade` lists the position under *No stop is guarding these*.
- [ ] **Oversized coverage** - a `qty` above the position refuses with nothing placed.
- [ ] **Bare confirm** - with exactly one order staged, `/trade confirm` places it. Stage a second and it refuses with both tokens rather than picking.
- [ ] **Status** - bare `/trade` lists what is staged, resting, unguarded and missing from the book, and answers while the exchange is unreachable.
- [ ] **Reconcile settles a recovered fill** - force an unreconciled intent, book the fill with `/record sync okx`, then `/trade reconcile`: it reports the row settled for you and the caps free up with no token typed.
- [ ] **Sync names its skips** - with a fill the book cannot take, `/record sync okx` names the symbol and the reason rather than printing a count.
- [ ] **Inverted exit** - `sl` above `tp` refuses with no algo order placed.
- [ ] **Fee-netted size** - a buy whose fee came out in BTC places an exit sized on the booked quantity, never more than the balance OKX shows.
- [ ] **Fee estimate** - the prompt's estimated fee is within a quarter of what the receipt charges. Further off, the receipt says so, and the venue's tier in its `fees` is what to correct.
- [ ] **Routing** - with one venue serving the market, no venue argument is needed. Register a second and a bare `/trade spot BTC buy` is refused with both named.
- [ ] **No auto-cancel** - delete the entry row: the next tick warns about the divergence and the OCO is still live.
- [ ] **A plan is not protection** - with a suggestion's stop on a holding and no exit resting, `/portfolio` reads `... from its stop · no stop order placed`. Place one with `/trade exit` and the qualifier goes.
- [ ] **A blip does not bury an exit** - a not-found that the venue answers again on a later tick restarts the window rather than counting toward it. Only five unbroken minutes of not-found mark the row gone.
- [ ] **Unattended refusal** - under `--mode bypass` an order is refused until `[trading.orders] allow_unattended` is set.
- [ ] **No remember button** - the `order_place` prompt offers deny and allow-once only.
- [ ] **Binance signing** - with `simulated = true` and demo keys, `/trade spot binance:BTC buy 0.001 sl 100000` reaches a prompt. An auth error here is the key, not the code.
- [ ] **Binance clock** - set the local clock 2 s ahead: `/trade` refuses with the clock message before anything is sent.
- [ ] **Binance receipt** - the fill shows average price, the fee in BTC, and a fill time from Binance's clock.
- [ ] **Binance dust** - try to sell less than 5 USDT worth: refused as below the minimum before anything is sent.
- [ ] **Binance exit** - `/trade exit binance:BTC tp <p> sl <p>` rests one OCO. Running it again refuses and names `/trade cancel`. `/trade cancel binance:BTC` removes both legs. A fresh `/trade exit` places again.
- [ ] **Binance exit fires** - rest an exit whose take-profit sits just above the last price. When it triggers, the next reconcile tick (about 60s) books the sale. **One ledger row, not two.**
- [ ] **Binance sync** - `/record sync binance` books the demo fills and ends with the line saying it checked coin by coin, in both languages.
- [ ] **Key audit** - `openalpha doctor venues --online` on a live key warns while Withdrawals is on or no IP is pinned.
- [ ] **Halt** - `/trade halt`, then confirm a staged buy: refused. A sell still places. Restart the daemon and `/trade` still shows buying off.

Two of these probe error codes taken from a third-party client rather than OKX's own reference: the cancel-race codes in **Rest and cancel**, and the not-found code in **No auto-cancel**, where a lookup misread as "gone" would close an exit that is still live. Both fail loudly, so a wrong guess shows up as an error, never as a wrong book.

### 10. Switch buying off

`/trade halt` stops every new buy until `/trade resume`.

- **Blocked:** `/trade spot ... buy`, a `/trade confirm` of a buy staged before the halt, and an `order_place` buy. The confirm is refused before any venue is called, so a token minted a minute before the halt cannot slip through.
- **Still works:** sells, `/trade exit`, `/trade cancel` and `/trade reconcile`. A halt exists to stop adding risk, and each of these takes it off.
- **Never touched:** a resting exit. The halt cancels nothing and never calls an exchange's cancel-all, so every stop stays where it stands.
- **Durable:** the switch is stored in the database, so it survives a restart and a DB export/reset.

The manual backstop sits at the exchange itself. On Binance, switch off **Enable Spot & Margin Trading** on the key in API Management. On OKX, remove the key's Trade permission. That stops sells too, which is exactly why the halt in `/trade` does not.

Internals: [dev/trading.md](dev/trading.md).
