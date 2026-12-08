# Data sources internals

For contributors adding or changing a provider. Which providers exist, which keys they need and the limits you can hit: [Data sources](../data-sources.md).

Code: `src/trading/sources/` (adapters, routes, registry, transport), contracts in `src/trading/kernel/source/`,
composition in `src/trading/wiring/composition/`. Boundary rules: [AGENTS.md](../../../AGENTS.md).

## What a source is

A source feeds the deterministic evidence pipeline: rows are parsed into kernel types, stamped with provenance, scored into
factors and cited in the suggestion. That is a higher bar than an agent tool, which only informs reasoning a human reads.

- Data good enough to be evidence ships as a first-party adapter with a parser, a schema, a rate limit and a failover route.
- Data the agent may read but never conclude from is an MCP tool the operator connects.

A provider is one id serving one or more kinds. Each `(kind, id)` pair is its own `Source`, registered under `kind:id`.

## The contract

### `SourceKind` and `SourceKindMap`

`SourceKindMap` (`kernel/source/source-result.ts`) maps each kind to the value it returns. It is the closed list of what the
system can ask for.

| Kind | Value | Note |
|---|---|---|
| `instruments` | `InstrumentRecord[]` | the tradable universe |
| `quote` | `Quote` | live or last settled price, plus the session window where the provider has one |
| `bars` | `Candle[]` | oldest session first; consumers read the tail as most recent |
| `sessionQuotes` | `SessionQuote[]` | the whole board in one read |
| `fundamentals` | `FundamentalSnapshot[]` | |
| `accounts` | `FiledAccounts` | every full-year and quarterly report the provider serves for one name |
| `events` | `MarketEvent[]` | where the provider publishes them: a cash dividend's `cashPerShare` (the market's price unit) and `paysOn`, a share dividend's `shareRatio` (new shares per share held), a rights issue's `shareRatio` and `subscriptionPrice` |
| `news` | `NewsItem[]` | |
| `macro` | `MacroSnapshot` | merged across providers |
| `policyRates` | `PolicyRateSnapshot` | the central bank's policy rates and interbank averages |
| `statReports` | `StatReport[]` | the statistics office's monthly report |
| `commodityPrices` | `CommodityHistory` | |
| `valuationRatios` | `ValuationRatios` | |
| `indexContributors` | `IndexContributions` | what each name added to one index this session, from a feed that takes no date |
| `indexValuation` | `IndexRatios` | the newest day of one index's own ratios |
| `flows` | `FlowSnapshot[]` | |
| `proprietaryFlows` | `ProprietaryFlow[]` | the proprietary desk alone, from a provider that publishes it sooner than the `flows` provider |
| `tradeSides` | `DailyTradeSides` | |
| `foreignRoom` | `ForeignRoom[]` | |
| `supervision` | `SupervisionSnapshot` | only names under exchange supervision, over the boards the read covered; a name absent from a covered board is unsupervised |
| `indexMembership` | `IndexMembership[]` | |
| `recommendations` | `AnalystRecommendation[]` | |
| `sentiment` | `SentimentSnapshot` | |
| `funding` | `FundingSnapshot` | |
| `marketCap` | `MarketCapRecord[]` | |
| `fx` | `FxQuote` | |
| `fxHistory` | `FxRatePoint[]` | oldest first; gaps on days neither currency's market traded |
| `goldBoard` | `GoldBoard` | merged across vendors |
| `goldBoardHistory` | `GoldBoardPoint[]` | oldest first; only the sessions the vendor published |
| `positioning` | `PositioningSnapshot` | CFTC, weekly and lagged |
| `etfFlows` | `EtfFlowSnapshot` | defined but unrouted: no provider verified against a live response |

### `SourceContext`

The request. Every field is optional because one type serves every kind.

| Field | Meaning |
|---|---|
| `market` | the request's `MarketRef`; absent for kinds with no market (FX, macro) |
| `instrument` | market-qualified instrument |
| `instrumentKind` | for providers that serve each instrument class from a different endpoint or unit; absent means cash equity |
| `ticker` | a market-less symbol (FX pair, commodity); never a substitute for `instrument` |
| `tickers` | a batch of symbols, for a provider that answers many in one request |
| `region` | scope for cross-market kinds |
| `feedScope` | picks one feed group when no market or region is named (the macro tape's `economy` feed) |
| `searchSubject` / `searchTopic` | for a text provider that does not index by symbol: the caller's own spellings of the subject and its field, so a name that is also an ordinary word does not return every other use of it |
| `fromDay` / `toDay` | `YYYY-MM-DD` trading days |
| `limit` | row cap |
| `live` | the price as it stands now, not the last settled close |

### `SourceResult<T>`

```ts
{ kind: 'available',   value, provenance: SourceProvenance[], caveats: Caveat[] }
{ kind: 'unavailable', reason, attemptedSourceIds, caveats }
```

Both carry caveats, so a success with problems can say so. `reason` is `unconfigured` (nothing routed), `unsupported` (no
source's `covers` accepted the request), `stale`, `empty` (every provider answered with nothing - final) or `failed` (at least one
routed provider could not answer).

`SourceProvenance` is per stamp, not per result: `{ sourceId, fetchedAt, freshness, observedAt? }`. Freshness is `live` or
`cached` and sits on each row, because a value assembled from four providers has no single answer to "is this fresh?".
`provenanceOf` returns nothing for an unavailable result: the ids it tried are for diagnosis, never citation.

Nothing invents a number to fill a gap, and nothing throws because a free provider lacks coverage. The one exception is
cancellation: an aborted signal propagates as `AbortError` through every layer. A source that throws anyway is caught by the
registry, logged as `trading.source_threw`, and answers `unavailable('failed')` with `source.payload-rejected`.

### A reading has to be recent, not just from today

A provider that stops updating does not report a failure. It answers with a bar from hours ago that carries today's date:
well-formed, indistinguishable from a live price, and invisible to failover. `isLiveObservation` (`markets/calendar.ts`) asks two
questions and a reading must pass both:

- **Which session it belongs to.** Newer than the last settled close, judged by session, never by instant: a closing auction
  prints minutes after the bell, and an instant test alone would read today's settled close as live for the rest of the day.
- **How old it is.** No further behind the clock than `TAPE_SETTLE_LAG_MS` (30 min) plus the longest an open tape can go
  without printing, `QUIET_TAPE_MS` (60 min: the CME metals halt) - 90 minutes in all. A genuine closing print is already
  `TAPE_SETTLE_LAG_MS` old the moment its session settles, so the budget is built from the two. Lunch breaks are exempt: the
  last print before the break stands for the whole gap.

`toLiveReading` (`markets/live-reading.ts`), the path for `/overview` and `/market`, applies the same age test
(`isRecentObservation`) to the settled day its caller already holds. The settle rule underneath is in
[Trading](../trading.md#a-session-settles-when-its-data-does-not-when-its-bell-rings).

A reading that fails either test is not an error. The market answers with the settled close the store holds, tagged
`market-data.quote-not-live`, so the screen says which price it is; it refuses only for a name the store cannot price at all.
Crypto does this through `liveOrStoredQuote` (`markets/stored-quote.ts`), VN equities through the same file's `storedQuote`.
`liveOrStoredQuote` measures a live crypto reading's move against the settled close it stands on, through `changeAgainstClose`, because the venues' own figure is a rolling 24-hour window that starts from a price no surface shows. Binance and MEXC publish the price and its instant only. OKX also publishes its move against `sodUtc0`, the 00:00 UTC price, which is the same session start; it stands in only while the store is behind the last settled session (every UTC morning until the daily refresh lands, and for a coin with no stored bars). Where neither exists the move is absent. Binance's `ticker/tradingDay` (`timeZone=0`) carries the UTC-day open but costs weight 4 against 2 and stamps `closeTime` at the day's end rather than the last trade, so it is not used. The crypto `/overview` headline rows follow the same rule: the market-cap board's own change is a rolling 24-hour window, so the row does not carry it, and a row whose daily bar could not be read states no move.

## Anatomy of an adapter

`createSource` (`sources/define.ts`) turns a spec into a `Source<K>`. Three shapes:

**Request spec** - declarative, one round trip. The adapter names the path and parses the payload; it never touches a client.

```ts
createSource({
  id: YAHOO_ID,
  kind: 'quote',
  format: 'json',
  http: options.http,
  covers: (context) => context.instrument !== undefined,
  request: (context) => {
    const listing = yahooListing(context)

    return listing
      ? { ...QUOTE_ATTEMPT_LIMITS, ...chartRequest(listing.symbol, { range: QUOTE_RANGE }) }
      : null
  },
  parse: (raw, context) => parsedSource(toQuote(firstResult(raw), context), proxyCaveats(context)),
  observedAt: (value) => value.observedAt,
})
```

**Loaded spec** - `load(context, signal)` for a read that is more than one request and a parse: several round trips in sequence
(a symbol resolution then a read, as in the shared `adapters/crypto-board.ts` builder that `coinmarketcap`, `coinpaprika`,
`coinlore` and `coingecko` use for their ranked board), a cursor walk (`vietcap` trade sides), or a result the declarative shape
cannot express. It returns the same `SourceFetchOutcome`, so failover and provenance behave identically.

**Paged** - `paged: { pageSize, pageParam?, extractRows }` on a request spec makes the transport fetch follow-up pages while a
page returns exactly `pageSize` rows, up to 20 pages or the page set's time budget, then hand all rows to `parse` once. No
adapter writes its own page loop. If a limit stops it while the last page is still full, the result carries `source.truncated`
instead of being silently cut off.

Rules for every adapter:

- **`covers` answers only about the shape of the request, never routing.** A source may *read* `context.market` to stamp what
  it parsed (`resolveRowTarget`), never *test* it to decide whether to serve, and never builds its own `MarketRef` or `Region`.
  `SOURCE_ROUTES` owns that.
- **`request` returning `null` means "not this request"** and resolves to `unavailable('unsupported')`.
- **Throwing from `parse` is the only way to reject a payload.** It maps to `source.payload-rejected`, never a transport failure:
  schema drift in one kind must not put every other kind of that provider on cooldown. A body that is not JSON at all (a
  bot-check or HTML page behind a 200) is different: it counts as a failed round trip and feeds the breaker. An adapter that
  folds after its transport call is outside that mapping and uses `mapOutcome` to get it.
- **Adapters do no I/O handling.** Timeouts, retries, the response cap, pacing, the breaker and request logging belong to
  `sources/transport/http.ts`.
- **The adapter owns its host's symbol vocabulary.** Yahoo's metals table is total because Yahoo answers 200 for an unrelated
  listing rather than 404 on an unmapped ticker.
- **A payload that states one quantity twice states it on two bases.** vndirect publishes both `EPS_TR` and
  `PRICE_TO_EARNINGS`. The first divides the trailing year's profit by that year's share count; the second uses the registry
  share count every other ratio in the payload carries, which takes effect on its own date after an issue or stock dividend.
  Taken as filed, `EPS_TR` priced a new share against the earnings of an old one: MBB read a P/E of 5.4 against the 6.2 the same
  payload published, and 66 of 652 names looked up to a fifth cheaper. The adapter reads the ratio and rebuilds the per-share
  line from it, so every field on a snapshot counts the same shares.

Shared parsing helpers live in `sources/rows/normalization.ts` (finite/positive guards, epoch-seconds to day in a named
timezone, candle construction, text sanitizing, tracking-parameter stripping) and `sources/rows/gold-board.ts`.

## Registration: facts are code-owned

`SourceFacts` is assembled once in `wiring/composition/source-registry.ts` from constants each adapter module exports:

| Fact | Owner | Why code-owned |
|---|---|---|
| `endpoints` | `SOURCE_ENDPOINTS` in `composition/source-facts.ts`, from each adapter's `*_DEFAULT_ENDPOINT` | no config can redirect a request at another host |
| `rateLimits` | `SOURCE_RATE_LIMITS` | the provider's published ceiling, or a rate a universe sweep sustains |
| `feeds` | `RSS_FEEDS` in `adapters/rss.ts` | a feed outside the allowlist is never fetched |
| `credentials` | resolved from the environment at composition | the raw secret never enters a config object |
| `plainUserAgentSources` | `PLAIN_USER_AGENT_SOURCES` in `composition/source-facts.ts` | which providers refuse a browser user agent - measured, not guessed |
| `requestShape` | `DAEMON_REQUEST_SHAPE` in `core/http-client.ts`, passed at boot; the browser root passes `PAGE_REQUEST_SHAPE` | the headers every request adds, and whether it follows a redirect |

Every daemon request goes out with `BROWSER_HEADERS` from `core/http-client.ts`, the headers of `DAEMON_REQUEST_SHAPE` (also the
default in `buildInit`, so venues, tools and channels inherit it), and fails on a redirect rather than following it: a common browser user agent plus its language header, because a client sending neither is what
bot-detection fingerprints. The product name is never volunteered to a provider.

`PLAIN_USER_AGENT_SOURCES` is the opt-out list: `fred` and its keyless sibling `fred-csv`. FRED's edge resets the connection on a
browser string, which arrives as no HTTP status at all, so failover cannot read it as a refusal. Adding an id takes the same
two-way measurement: probed across every provider host (2026-09-21), the browser string is equal or faster everywhere else, and
`home.treasury.gov` tarpits the plain one at 18.0 s against 1.7 s - a guaranteed timeout under the attempt deadline.

An endpoint may be a list (`giavang` has a fallback origin). That is transport failover across the same backend, distinct from
route failover across providers. Each host gets its own attempt deadline, so a primary that hangs still leaves the fallback
its turn. `buildEndpointMaps` keeps the origin (the trusted-host list) and the endpoint's path prefix separately, so
CoinGecko's `/api/v3` is not lost.

Credentials: `SOURCE_CREDENTIALS` declares, per source, the default variable *name* (`COINGECKO_API_KEY`, `FRED_API_KEY`, `BLS_API_KEY`) and the catalog line saying what setting it adds (`trading.source.credential.<id>`, which `doctor` prints); `SOURCE_CREDENTIAL_ENV` is derived from it.

- `[trading.sources]` may rename a variable, never name a value or a host. A rename aimed at a source that takes no credential is
  a boot-time `OperatorConfigError` (`errors.configSourceNoCredential`).
- `resolveCredential` (`core/security/credentials.ts`) reads the variable, then the same name with the product prefix
  (`OPENALPHA_FRED_API_KEY`).
- A request that declares a credential placement (`header` with an optional prefix, or `query`) with no secret resolved is an
  `OperatorConfigError`, unless it is marked `optional` (`bls` sends `registrationkey` only when `BLS_API_KEY` is set).
- A source whose facts say `keylessTier` registers either way, and `unavailableSources` still lists it so `doctor` and `key list`
  name the variable.

A source that needs a key and has none is not registered, so its kind falls through to the next provider. Boot logs one
`trading.source.skipped` warning naming each skipped source and the variable it wanted. A keyless install is a supported reduced
mode. `unavailableSources` answers the same question as plain data, so `doctor` shares the check without booting (plugin
sources are outside it: their credential facts arrive with the module, which only boot loads).

Registration is phased: `createSourceRegistry` opens a phase, every built-in and plugin source registers, then `close()`. A
source whose `(kind, id)` has no position in the route table is rejected with `source <kind>:<id> has no failover position`: a
provider that cannot be reached is a composition bug, not a silent no-op.

`resolve` keeps a slow kind's last available answer per registry (`sources/freshness.ts`): `funding` 15 minutes, `sentiment` 3 hours,
`positioning` 6 hours, keyed by kind and the whole context, bounded per kind. A failure is never kept, nor an answer whose caller
aborted. A quote is not cached: the page's poll is what renews it. The answer keeps its original provenance stamp, so it never reads
fresher than it is.

## Routing

`SOURCE_ROUTES` (`sources/routes.ts`) is a table of `kind -> scope -> ordered source ids`. The table in reading order per market is
on the [user page](../data-sources.md#routing). Scope resolves in this order, first hit wins:

1. `context.market` (`equity-vn`, `equity-us`, `crypto`, `gold`, `gold-vn`)
2. `context.region` (`us`, `vn`) - for the cross-market kinds
3. `'*'` (`ANY_SCOPE`) - where the kind has no owning scope at all (`fx`, the macro news tape)

`resolveRouteOrder` puts first-party ids ahead of plugin ids, so a plugin is never tried first. `withVenueQuoteLead` moves the
`crypto` default venue to the front of the crypto `quote` route when that venue is also a provider. `news` is per market plus `*`
for the macro tape; where a market has two providers (VN equities, crypto) they split requests rather than fail over: a name's
own headlines come from the first, a market-wide read from `rss`.

### Route order and adapter notes

Order is a judgment, not an accident.

**VN quotes and index levels.** `vndirect` leads because its session row is written while the market trades. It declines a level
outright, so an index or futures contract falls to `vietcap-chart`, whose one-minute series keeps updating through the session.
`entrade` stands behind because its intraday series cuts off the newest bars for some request windows and answers hours behind
without failing. Measured at 15:03 ICT: a 14-day window returned VNINDEX's 10:45 bar while 13- and 15-day windows both returned
the 14:45 close, and three identical 14-day calls returned three different tails. Neither that miss nor a stale close is visible to
failover, which is why the quote capability ages every reading it is handed (see
[A reading has to be recent](#a-reading-has-to-be-recent-not-just-from-today)).

**`vietcap-board` and `vietcap-chart` register under their own ids**, not `vietcap`: breaker, failure counter and pacer bucket are
keyed on the id alone. `vietcap-board` reads the whole board once and answers `sessionQuotes` and `foreignRoom` from one payload
(`vndirect` leads because its rows are the ones the settled evidence is built from, so a live count and a stored one measure one
population). Sharing `vietcap` would black out `indexMembership`, which has no second provider, for five minutes after three bad
board responses, and put a 4 MiB board read in the same token bucket as the per-name `tradeSides` sweep. `vietcap-chart` charts
every HOSE index, so a board sweep's failures must not black out the series the ETF factors score against; it serves `bars` and
`quote` under one id because they share host and path, so a fourth id would buy no isolation.

**VN `bars` order.** `vndirect` publishes no index rows (it declines them in `covers`, so an index costs it no request), so
`vndirect-index` is the first provider an index reaches. Measured 2026-11-03: its closes were identical to `vps` over 953 sessions
(VNINDEX, VN30) and to `vietcap-chart` and `vps` over the whole 280-session window on all ten indices read (VNINDEX, VN30, VN100,
VNMIDCAP, VNDIAMOND, VNX50, VNFINLEAD, VNFINSELECT, VNSHINE, VNMITECH), so a provider switch fires no `restatementOf`. VNINDEX runs
back to 2017-08 (2,294 sessions). `vietcap-chart` is the next provider because it matched everywhere. Its `to` bound includes a
bar stamped at exactly that second and rounds up otherwise, and its daily series carries today's still-forming bar, so the adapter
drops anything past the settled day instead of trusting the bound. `entrade` is behind it because it answers wrongly without failing: its stored closes for VN100
and VNMITECH disagreed with all three others on 22 sessions each (2026-04-01 to 2026-06-09), and its stored VNINDEX and VN30 volumes sat 8% from
`vndirect-index`'s on average (up to 84%). It still charts some indices at the depths this tree
reads, and answers `invalid symbol` for the rest, so the route falls through.

**`vndirect-index` registers under its own id**, so an index outage cannot open the breaker the share kinds' bars share, nor a
share sweep's failures the one an index needs. Same host, separate breaker. Provider facts the adapter owns:

- `/v4/vnmarket_prices?q=code:<ticker>~date:gte:<from>~date:lte:<to>&sort=date`, one request an index (a page per 500 sessions).
  The code is the exchange's spelling except for VNMIDCAP, which is `VNMID` here as at `vps`. The HNX index is `HNX`; `HNXINDEX`
  answers an empty page.
- The reply is newest first whatever `sort` asks, and carries today's still-forming row, dated `2026:11:03` in some replies and
  `2026-11-03` in others. A final row is stamped 15:01 or later. The adapter drops a row whose day does not parse and anything past the
  settled day, then sorts oldest first.
- Volume is `accumulatedVol` (matched plus put-through, the figure `vietcap-chart` publishes); `nmVolume` alone is 17% under it.
  No turnover is stored, as for every other level provider.
- `covers` takes an `index` and no `future`: the endpoint carries no futures contract (`VN30F1M` answers an empty page), so a
  future asked of it would spend a request to say nothing. An empty page is a settled miss and the route moves on.
- The last page of a long window carries no `totalElements`; `getJsonPages` stops on a short page. Two replies came back truncated while
  measuring, which the transport's retry covers.
- Stored index volume keeps the `entrade` basis on held days until `/refresh equity-vn force` re-bases the window, so `market_bars` can show both bases meanwhile.

`vps` is last. With `entrade` declining them (it charts the four headline indices only), the ETF benchmarks VNDIAMOND, VNFINLEAD, VNFINSELECT, VNMIDCAP, VNSHINE and VNX50
still had `vietcap-chart` and `vps` behind `vndirect-index`, so no single refusal takes them out. VPS Securities' feed carries them 707 sessions deep against vietcap's 673, every
close identical over 125 sessions measured. Provider facts the adapter owns: the feed spells VNMIDCAP `VNMID`, and its `to` bound
rounds **up** to the day, so the settled day is applied to the parsed candles rather than trusted to the query. Its turnover is
matched orders only, 17% under vietcap's (which adds the put-through leg after the session), so it may only back a provider whose
volume no factor reads. The ETF factor reads closes and `restatementOf` weighs the close, so nothing downstream sees the difference.

**A re-basing is converted, not closed.** `restatementOf` (`markets/bar-restatement.ts`) compares every overlapping session's new
close with its stored one. When the changed sessions share one factor and every session after them is unchanged (a dividend or a split moves the
sessions before the ex-date together), the result carries a `rebase` (`factor`, `through`), and `rebaseOpenCalls` rescales the open calls and plans
on the name dated on or before `through`, so they keep counting. Any other restatement (a data fix, a changed session after an unchanged one, factors
that disagree) closes open plans, deletes holds and leaves `return_pct` null, as before. The scorer's `isRestatedSince` stays the fallback for a
market with no stored series.

**`indexMembership` order.** `vietcap` leads and `vps-board` (`bgapidatafeed.vps.com.vn/getlistckindex/<index>`, a JSON array of
tickers) backs it. Both read the pair of baskets through one loader (`rows/index-baskets.ts`), every basket or none. Measured
2026-11-03, the two VN30 lists were identical (30 of 30), but VPS's VN100 list ran behind: nine names on each side differed, and
four of its own VN30 names (BSR, MCH, TCX, VPL) were missing from it, where vietcap's lists nest. A basket pair that does not nest
would stamp a large cap as mid cap, a wrong tier rather than a missing one, so `vps-board` refuses a pair whose VN30 is not inside
its VN100 (`source.payload-rejected`); on that day it answered nothing and the stored tiers stood. It registers apart from `vps`
because it is another host. An unknown index answers 200 with an empty body, which this tree never asks for.

**`sbv`** reads the State Bank's policy rates and interbank averages off its rate page. A page whose wording changes fails the
parse and writes nothing; no value is guessed. The page shows today only, so history is what `refreshPolicyRates` (the VN `macro`
kind, run beside `refreshFxSeries`) stores each pass: policy rates stamped with the refresh session, interbank rates with the day
the page states.

**`nso`** reads the statistics office's monthly report through its WordPress API. Every report carries one tag and is posted early
in the month after the one it covers (listing pages skip reports; the tag does not). The request is `/wp-json/wp/v2/posts` with
tag `727`, one per month: a covered month is fetched from the next month's posts, never found by slug (slugs carry typos), and
the series is valid from September 2024. The host is intermittently unreachable from abroad, so the extraction loop retries on
its next tick. The report text is sanitized like a headline (the prompt and the verbatim-quote check read the same sanitized
text); a blocked pattern drops that report, which then reads as not yet posted.

**`trading.macro-extract`** is a daemon job (`wiring/tasks.ts`); markets get no model. Each tick it reads up to its batch of unread
`nso` reports, plus Vietnam PMI and public-investment headlines from `news_items`, through `[[model_tiers.extraction]]` (falling
back to `[[models]]`). `macro-extract/verify.ts` keeps a figure only if its quote is verbatim in the source (both compared in
Unicode NFC, since the office's pages mix decomposed accents), its number appears in the quote, a change series' sign matches
the words before it (`giảm` is negative; levels such as PMI are never sign-checked), its month is the document's, and it lies in
the series' range. A kept figure and its quote land in `series_points` and
`series_provenance` in one transaction with the `macro_documents` row. A press figure never replaces the statistics office's.
A read whose reply was unreadable or had a figure refused stays unread and is tried again on a later tick, up to three
reads of that document in all; a report series printed only quarterly would otherwise stay stale until the next quarter.

**`vietcap-statements`, `vndirect` ratios, commodities.** `vietcap-statements` serves a name's full-year and quarterly accounts.
`vndirect` serves `valuationRatios` (daily P/E and P/B plus five-year averages). `commodityPrices` has two providers that never
rank one commodity against the other: `vndirect`'s exchange feed is daily and `fred-csv` (FRED's keyless chart download) carries
the monthly series no free daily feed has.

- A `vietcap-statements` call returns eight years, so `annual_accounts` is neither durable nor archived: a refetch rebuilds it.
  A quarter is kept with a balance sheet and income statement alone, because the provider files its cash flow later; a year still needs all three statements. A partial quarter leaves its cash lines absent, and every trailing sum, free cash flow and cash conversion that needs them goes absent with it, never zero. The `cash_flow_source_id` column is set when the cash lines came from `cafef-statements`.
  The 34 quarters go to `quarterly_accounts` and are read as a trailing year past the newest audited one, and the newest five also as quarter rows against the same quarter a year earlier (`AccountsHistory.quarters`, built in `markets/accounts-quarters.ts`).
- A bank is recognized from its balance sheet, never its sector. The provider zero-fills the codes of other families, so a
  positive customer-loans line (`bsb104`) marks a bank and `isBankLines` (`kernel/market/annual-accounts.ts`) tests for it. The
  optional `NOTE` section costs only the bank lines when absent. Outflow lines are stored sign-flipped (`OUTFLOW_LINES`).
- `cashFlowToDate` is `cafef-statements`' year-to-date cash-flow table for one quarter.
  - **When it is asked.** The accounts refresh asks for it only when a non-bank name's newest quarter is the watched one and lacks cash flow, and every earlier quarter of that year is on file with it.
  - **How a quarter is derived.** The quarter's own figures are the year-to-date figure less those stored quarters (never one CafeF column less another: its earlier columns are the pre-review filing), and they are kept only when the year-to-date pre-tax profit matches the stored quarters' sum within `CASH_FLOW_MATCH_TOLERANCE`.
  - **Blank cells.** CafeF leaves a zero blank, so a blank cell in a listed row reads as zero, but a blank operating cash flow or pre-tax profit refuses the page, since the fill is built and checked on those two; labels are matched in composed Unicode form, and a column with every cell blank is a quarter not published yet.
  - **Keeping a fill.** Any quarter `vietcap-statements` still serves without cash flow keeps what an earlier fill stored while its pre-tax profit is unchanged, whether or not it is still the watched one, so CafeF is asked only when no fill is stored, and a refused answer or a failed check leaves the quarter partial.
  - **Re-asking.** A quarter with no cash flow, or with CafeF's, is asked again once each settled session while it is the watched one (an interval from the run's start would miss by the minutes the previous fetch took); suggest never calls CafeF.
  - **Caveats.** Two caveats say what is missing: `factor.accounts-quarter-partial` and `factor.accounts-quarter-late`. Every accounts caveat reaches the report on the quality line when the name has a current score; these two also come through the accounts capability itself, so a name with no current score still shows them.
- Two provider lines are deliberately unread: its operating profit, because core operating profit is gross profit less selling
  and admin (`markets/equity-vn/accounts/history.ts`), and its EPS, which is not restated for stock dividends, so shares are
  common capital over `VN_SHARE_PAR_VND`.
- A line the provider stops filling raises `factor.accounts-lines-dropped` and reads as absent.
- `commodityPrices` and `valuationRatios` are read at analysis time and never stored. `vndirect` serves them from
  `/v4/commodities` and `/v4/ratios`, per name since `fromDay` or for all names on one `toDay` session with their five-year
  averages. A `fred-csv` body without the CSV header fails the parse rather than reading as empty. A loss-making year has no
  P/E, and missing is no reading; a non-trading session answers empty, so the reader steps back one session.

**News topic filter.** `FEED_TOPIC_TERMS` (`adapters/rss.ts`) maps a feed id to terms, and `loadFeeds` passes each feed's items through `withOnTopicItems`: an item stays only when its lower-cased title (Vietnamese casing) holds one of them. Only the two general-news feeds (`economy-vn`, `politics-vn`) have an entry, both `VN_ECONOMY_TERMS`, so the filter also reaches the macro tape and `equity-vn` stock news, not only the brief; a feed with no entry keeps every item. `SCOPE_FEEDS.crypto` is `['crypto']` alone, so crypto no longer reads `economy-global` (CNBC), the one feed a browser can read: the web edition has no crypto headlines, and its docs say so.

**`fred` S&P 500.** `us-equity-index` (field `index`) reads FRED `SP500` as an optional series (`OPTIONAL_SERIES`) and is listed in `FRED_MACRO_PROFILE.series`. No driver policy weighs it, and `driversFrom` iterates only weighted ids, so it is never reported missing. The brief's `world-markets` section quotes it from the keyed read; FRED republishes S&P Dow Jones Indices' notice on it, so the row names its source.

**`giavang` history fallback.** When the board snapshot is unavailable (the dealers have not revised yet), the `gold-vn` overview reads `goldBoardHistory` `SJC_FALLBACK_SESSIONS` sessions back and keeps the newest SJC-bar point before today on a day the counters were open (`createSettledBarFilter`: the vendor carries a Sunday entry that repeats Saturday, and `calendar.isTradingDay` rejects it). The row is dated by `closedOn`, carries `changePct` only when an earlier point exists, and no premium. A failed read leaves no row; the caveats are the snapshot's, then the history's.

**`proprietaryFlows` is not a failover for `flows`.** `cafef` publishes the proprietary desk alone, with no foreign figures. It
leads that desk by two sessions, while `vndirect` drops whole sessions of it (four of 68 trading days, measured over four
months). The flows reader asks for it only over the sessions still missing that leg, never the newest: the desk publishes after
the close, so those are missing at every provider, and asking would sweep the universe daily for data nobody holds yet.

**`vndirect` foreign flows.** A session where every name's foreign buy and sell value are zero is one the endpoint never filled (it was measured answering all zeros for a session that traded trillions), so the market read drops that day and it reads as absent until a later pass fills it; a single name at zero is normal and stays.

**Crypto quotes** lead with the `crypto` default venue (`default_for` under `[trading.venues.<id>]`, `binance` unless set) when it
is also a provider: a plan priced anywhere else quotes a number the operator cannot get filled at. `okx` does not list every
name; one it lacks answers code `51001`, which the adapter maps to a business miss so failover moves on without counting a
provider failure. The three quote providers are keyless and not metered by the month, which matters because the alert loop reads a
quote per watched coin every tick; a metered primary would burn its quota on a background loop. That is why CoinGecko serves the
market-cap board, one rate read and the dong's FX history, not the quote path.

Binance asks for `symbolStatus=TRADING`: a pair it has halted keeps answering with its last trade forever, and the filter turns it
into the 400 that failover already understands. Unfiltered, a halted LITUSDT would quote 0.743 while OKX, Bybit and MEXC trade it
at 4.6, an 82% gap that drives the ATR stop below zero and reports the plan as having too little data.

`mexc` lists far more spot bases than Binance and Bybit between them, so it serves some top-ranked coins neither carries (a
remainder is listed by no routed venue). It is third in `bars` on purpose: the long tail it uniquely covers is where reported
volume is least trustworthy, so it answers only for a name the majors decline. Its bars carry no `takerBuyVolume` (no aggressor
split), which `Candle` models as absent rather than zero.

`yahoo`, last in the crypto `bars` route, lists a coin against the dollar while the crypto book prices in USDT. Any coin bars or quote it serves carry `source.dollar-quote`, which names the source and says the price is a dollar price read as USDT, a gap of under a percent, rather than paying a second request a coin to convert it.

**`fx`** is one `ANY_SCOPE` list whose members do not overlap.

- The coin providers lead and pick their own work: they cover only a pair whose base is a coin they can price. `yahoo` and
  `er-api` split a pair into two ISO codes, so a seven-character `USDTVND` fails their `covers`.
- `coinbase` leads the pair it trades because the crypto book is valued through that rate; `okx` backs it because coinbase's
  book is the deeper one.
- `fxHistory` is `yahoo`, then `coingecko` for `USDVND`, then `vietcombank` for the VND pairs: the coin providers quote spot, not dated history, and `er-api`
  publishes today's board only. Measured 2026-11-03 over the 60 sessions 2026-08-10 to 2026-10-30, with every day present and a
  request taking 0.5 s: the bank's transfer buy rate sat 194 VND (0.75%) below Yahoo's on average (range 120 to 264), where the
  midpoint of its transfer buy and sell rates sat 4 VND away (range -70 to +74), so the adapter publishes the midpoint. The bank
  sets its board once or twice a day, so a day's rate is not the market's close: its daily moves correlate 0.23 with Yahoo's, and its
  5-session moves differ by 0.12% on average (at most 0.41%). It therefore only backs `yahoo`, and a window it answers is whole or
  refused.
- `coingecko` answers `USDVND` only, as USDT's price in dong from `/coins/tether/market_chart/range` with a daily interval: one request
  a window, up to 365 days, where the bank costs one a weekday. A proxy, so it sits below `yahoo` and carries `source.token-fx-proxy`;
  it leads where `yahoo` is unreachable (the web edition), ahead of the bank. Measured 2026-11-04 over the 108 sessions of the gold
  premium's window against Yahoo's `USDVND=X`: 0.06% apart on average, 0.24% at the most, and 0.09% / 0.23% against ten bank midpoints. A
  point is stamped 00:00 UTC, 07:00 in Vietnam, and read as that UTC day's rate, which the premium's lag rule then lets price that day or
  a later one, never an earlier one. A reading of the day in progress appended after the midnight point is dropped.
- `vietcombank` asks `api/exchangerates?date=<day>` a weekday at a time: the board repeats Friday's rates on a weekend, which is no
  new reading, and a day it has no board for answers `Count` 0. The window is capped at 63 calendar days, about a month of sessions
  and 45 requests; the gold premium's 108-session backfill is declined and belongs to `coingecko`, or `yahoo`. A failed day fails the
  window, so a hole is never stored as a day the bank did not publish.
- A fiat pair reaches `yahoo` untouched. A coin's dollar leg (`USDTUSD`, the bridge leg of a `USDTVND` rate) reads Yahoo's
  `USDT-USD` listing, refused unless it answers as a cryptocurrency. Without it, a past day's rate carried today's peg and moved
  on every call while naming that day.
- There is no fallback from `USDTVND` to `USDVND`: USDT is a different instrument in a different market, and a substituted rate
  is worse than the gap `valuation.fx-missing` reports.

### Health demotes, it never promotes

After route order, `orderByHealth` does a stable sort that moves degraded providers behind healthy ones. Degraded means the
breaker is open or the newest recorded event was a failure (`recordSuccess` clears the failure code).

`lastFailureCode` is a `CaveatCode`, and `toCaveatCode` produces only four: `source.timeout`, `source.rate-limited`,
`source.unavailable`, `source.payload-rejected`. `/sources` shows each through `trading.source.failure.<code>` and
`renderProvidedValue` (`features/market-data/render/sources.ts`), so a code the catalog has not caught up with falls back to the
code itself rather than a raw key. The full `trading.caveat.<code>` sentence is the wrong shape for that row: it names the provider,
which the row already leads with.

Ordering by how recently a provider succeeded is rejected: it ranks a provider by work it did for another kind. One `marketCap`
call put CoinGecko ahead of Binance for every `bars` request that followed, and the paced fallback served a whole screen the
unpaced primary was routed first for.

### Failover vs merge

`SourceRegistry` has two operations; the difference is whether providers are interchangeable.

- **`resolve`** - failover. Walk the eligible providers in order; the first `available` result with a usable value (a non-empty
  array, or any non-array) wins. Outage notes from providers it passed over fold into one `source.recovered` line naming the one
  that failed and the one that answered. If none wins:
  - when every provider answered (empty, declined as `unsupported`, or only `source.symbol-not-found`,
    `source.ambiguous-symbol` or `source.empty-window` caveats), the result is `unavailable('empty')`, with each empty provider
    named by `source.empty-window`. A suspended name or a small cap with no foreign flow is healthy and must not read as an
    outage. That note is emitted only when the whole route came up empty, so a recovered request says nothing about providers it
    passed over;
  - otherwise `unavailable('failed')` listing every id attempted plus `source.no-available-provider`, and one
    `trading.source_route_exhausted` warning per scope per minute (a universe sweep exhausts the same route once per name).
- **`resolveAll`** - merge. Every routed, covering provider runs in parallel and the caller combines results in route order, which
  is also precedence. A leg whose breaker is open is skipped, not called (one dark provider would spend its whole deadline on every
  merged read), and answers `unavailable` with `source.breaker-open` naming the source, so a merged read missing a provider never
  looks complete; only the breaker, never `isDegraded`, so one failure does not drop a leg having a bad minute. Callers merge for two
  reasons.

  Most merge because no single provider covers the subject:

  - `macro` - no provider publishes every series; the keyless `treasury`/`bls` pair leads so an unkeyed install still reads
    macro. Each macro source is fronted by one gate (see Macro under Caches).
  - `goldBoard` - no vendor quotes every domestic form, so the first usable board would drop any form only a later vendor
    carries. `giavang` leads because it carries SJC's own quote; the SJC bar `pnj` resells is used only when `giavang` does not
    answer.
  - `supervision` - `hsx` is HOSE's own listing service and `ssi`'s broker board is the only free endpoint that also carries HNX,
    so the union covers the market. Each read states the boards it covered; a board no read covered leaves its names unknown,
    not clear. `supervisionCache` (`evidence/supervision.ts`) holds the merged read per board day, in as many slots as the
    cross-section cache, so the board, the screened-names stamp and the brief's previous-session board share one read per day.
    `refreshMarketData` clears the held reads as every pass starts, scheduled or forced, so a pass reads the lists as they
    stand then. A read that misses an admitted board (HOSE or HNX) is held too, so a provider that keeps refusing is asked
    once per board day in each pass, not once per board build; the caller gets the last good read instead, with
    `source.supervision-carried` naming that read's day, or the incomplete read itself while there is none. The last good
    read is the newest complete one and survives the clear. Surfaces state the gap over the names they judged through
    `judgedSupervisionCaveats`: `/screen`, and the brief's `watchlist-dropped` and `screen-delta` (both boards). The web
    edition reaches neither provider, so its held read covers no board: every list gate stays open and those surfaces carry
    `source.supervision-unavailable`.

  `proprietaryFlows` merges for the other reason. It has one provider, but failover would treat an answer of no rows as a
  failure, and here that answer is the useful fact: a desk that traded nothing still closes the gap.

Both check the caller's signal before doing work and throw on abort.

### The browser route set

A page can read only the providers whose server lets a web page call it (CORS), so the web edition serves a subset of `SOURCE_ROUTES`. Three pieces make it:

- **`BROWSER_REACHABLE_SOURCES`** in `composition/source-facts.ts`: the provider ids that passed the measurement below, alphabetical. A provider that tightens CORS later leaves the set by deleting its line, and the feature it served reads as off in the page.
- **`toBrowserRoutes(routes, reachable)`** in `sources/routes.ts`: keeps the table's order, drops every id not in the set and drops a scope left with no provider. An emptied scope is then *not served*, never failed. The browser root passes the result as the registry's `routes` option; absent, the registry takes `SOURCE_ROUTES` (the daemon). A built-in provider the table leaves out has no failover position, so it is not registered at all.
- **`BROWSER_FEEDS`** in `adapters/rss.ts` and `withReachableFeeds`: `rss` stays in the set because one feed (CNBC) answers a browser, but each feed is a separate origin. The browser root passes only the readable feeds as the `feeds` fact, and a news scope whose feeds are all unreadable loses `rss` yet keeps its key, so a lookup never falls through to the `*` scope. The `*` route also carries the macro tape (the Fed and cafef feeds) beside the economy wire (CNBC), so `rss` cannot leave it; instead `rss` does not cover a request whose scope has no readable feed, and the macro tape reads as not served, with no caveat. Nothing replaces it: NSO's posts are one monthly report body, and VNDIRECT's `macro_news` group is a single trade magazine's ministry and provincial press releases.

Host-stated facts travel with it (`HostSourceFacts`: `plainUserAgentSources`, `feeds`, `attemptTimeoutMs`). A page cannot set `user-agent`, so the browser passes an empty `plainUserAgentSources`, and a longer attempt deadline than the daemon's (`SOURCE_ATTEMPT_TIMEOUT_MS`, 15 s), because a slow edge (`treasury` was measured at about nine seconds) would otherwise clear the default by under a second.

**The request shape differs too.** `DAEMON_REQUEST_SHAPE` sends `BROWSER_HEADERS` and treats a redirect as a failure. `PAGE_REQUEST_SHAPE` sends no header of its own and follows redirects: any header outside the CORS-safelisted few forces a preflight the provider may not answer, and a page reads a manual redirect as an opaque response. `NetworkPolicy` takes no shape (its manual redirect is the SSRF per-hop check, not presentation); the page's `fetch` is bound as a `FetchGuard` instead (https only, no credentials, no IP literal or local name, no secret in the URL, the caller's allowlist, a deadline).

**Measuring.** `scripts/research-browser-cors.ts` is the authority for the set. It runs every routed adapter against a recording `fetch` under `PAGE_REQUEST_SHAPE`, so the request it measures is the one the real adapter and transport build (path, parameters and headers), never a host root, which misreports: cafef's root has no CORS header while its `GDTuDoanh.ashx` sends `*`. It then sends each recorded request once with an `Origin` header, follows redirects by hand because a browser checks every hop (after a hop to another origin it sends `Origin: null`, as a browser does), and sends an `OPTIONS` preflight first when the request is not simple. It is read-only (GET and OPTIONS to public endpoints, one request per provider origin), reads a credential only from the environment and lists a keyed provider as not measured without one. It prints each result, the ids that pass, the two diffs against `BROWSER_REACHABLE_SOURCES` (in the set but failing; passing but not in it) and the browser route table with each cell `full`, `reduced` or `off`. It stands outside the runtime on purpose, because it fires real requests the runtime never sends this way.

A bare client is not a page: a provider whose WAF or CORS depends on headers a page sends can pass the script and fail in a real browser (`vietcap-statements` did: 45 of 45 requests failed from a page, so it left the set), and one that blocks a headless user agent (`vndirect`) needs a headful browser to check. Re-measure from a real page before adding an id, and let the script's diff drive every edit of the set. The page's content security policy derives its `connect-src` hosts from the same tables, so an id added here reaches the policy at the next `build:web` and nothing else lists hosts.

## Transport

`createSourceHttp` (`sources/transport/http.ts`) is the single client: one instance shared by every adapter, holding the pacer and
the health log. These constants are the global defaults - what a request gets when it asks for nothing specific.

| Knob | Value | Meaning |
|---|---|---|
| `REQUEST_BUDGET_MS` | 35,000 | wall-clock ceiling for the whole request, pacing and retry sleeps included |
| `ATTEMPT_TIMEOUT_MS` | 10,000 | per-attempt deadline inside that budget (bulk default) |
| `RETRY_MAXIMUM_ATTEMPTS` | 3 | bulk default |
| `RETRY_INITIAL_DELAY_MS` / `RETRY_MAXIMUM_DELAY_MS` | 500 / 5,000 | backoff bounds |
| `MAXIMUM_RESPONSE_BYTES` | 2 MiB | body cap, unless the request declares its own (`sec-data` company facts: 8 MiB) |
| `MAXIMUM_PAGES` | 20 | follow-up pages one fetch chases |
| `PAGE_SET_BUDGET_MS` | 120,000 | ceiling over a whole page set; without it a twenty-page read is twenty request budgets in series |
| `BREAKER_FAILURE_THRESHOLD` | 3 | consecutive failures before the breaker opens |
| `BREAKER_FAILURE_WINDOW` / `BREAKER_FAILURE_RATE` | 20 / 0.5 | recent outcomes the failure *rate* is measured over, and the share that must have failed |
| `BREAKER_COOLDOWN_MS` | 300,000 | how long it stays open; it closes only when this runs out, since a success from a request sent before it opened says nothing about the provider now |

Two kinds of read share this transport. A **bulk read** (refresh sweep, bar history) takes the defaults, because finishing matters
more than finishing now. A **quote read** (`/price`, the watchlist pulse, every alert tick) adds `QUOTE_ATTEMPT_LIMITS` (8,000 ms,
1 attempt), so a dead primary costs one short wait before failover instead of three backed-off retries while somebody waits at
a prompt. The numbers live in one exported constant so quote adapters cannot drift apart. 8,000 is what a loaded run measured:
yahoo answers a lone quote in about a second but took 2.2 s to 5.3 s inside a brief sharing the process with a hundred other
requests, and a tighter bound reported a live provider dead on every run.

One request, in order:

1. **Guard.** An aborted caller signal throws. An open breaker returns `source.breaker-open` without touching the network.
2. **Resolve the target.** The provider's registered origin plus base path, or - for a feed request - the allowlisted feed URL
   named by `feedId`. Anything else is unroutable and reported as `source.unavailable`.
3. **Inject the credential.** The request declares placement only; the transport reads the resolved secret. Where the secret may
   travel: [Security invariants](#security-invariants).
4. **Pace.** A token bucket per provider that declared a limit, refilling continuously so the wait is computable without
   polling. The bucket holds a quarter of the minute's budget (`BURST_FRACTION`, at least one token, or the provider's own `SOURCE_BURST_LIMITS` entry when that is smaller): a cold process spending
   the whole minute at once is refused by a provider that meters a shorter window. Sustained throughput is still the declared
   rate. Pacing happens *before* the call rather than recovering after a 429: without it a wide watchlist trips the breaker and
   loses the provider for a cooldown. Every retry takes its own token, since a retry is another request the provider serves. A call whose budget runs out
   while it waits for a token never reached the provider, so it answers `source.timeout` without touching the breaker: a deep
   queue behind a healthy provider must not open it.
5. **Send, with retry.** `isRetryable` covers timeouts and `408 425 500 502 503 504`; any other status is the provider's answer
   and repeating it returns the same. A 429 is decided by its headers: retried only if it carries `Retry-After`, because an
   allowance that is used up says nothing and repeating the call spends more of what ran out - how a month's quota disappears in
   an afternoon. A `Retry-After` on a 429/503 is also a server-set floor: backoff applies on top but never waits less. A floor
   longer than what is left of the request budget is not waited out: the retry is skipped, so the 429 itself is what gets
   mapped (`source.rate-limited`, with its `Retry-After` handed to the breaker) rather than a budget that expired mid-sleep
   and read as `source.timeout`.
6. **Record health, then map.** The breaker sees the round trip whether or not the body maps, because a schema mismatch is not a
   transport failure.
7. **Log.** One `trading.source_request` debug line per round trip with `sourceId`, `path`, `status`, `elapsedMs` and `pacedMs`
   (queue wait timed apart from the wire; a pacer can hold a call for a minute and a wait counted as latency reads as a slow
   provider). Both use `performance.now()`; wall-clock deltas would go negative across an NTP step.

The breaker opens on any of three signals: the first response that names its own backoff; three consecutive failures (one
timeout inside a sweep of hundreds of requests says nothing about health); or half of the last twenty outcomes failing. The
streak catches a provider that stopped answering; the rate catches one that answers half the time, where a fan-out's successes
keep resetting the streak while every failure pays its full retry budget. `summary()` exposes `{ id, lastSuccessAt?,
lastFailureCode?, breaker }` and never a URL, credential or provider message: a health view is where a leaked key is least
noticed.

## Limits and caps

Which tier a cap lives in is the design decision: a number describing the *provider* is a fact owned by code; a number describing
the *call* travels with the request.

### 1. Global transport defaults

The table under [Transport](#transport): one value for every provider. Network tuning, not operator judgment: a provider answers
inside it or failover moves on.

### 2. Per-source facts

The only cap held per provider is the rate limit, `SOURCE_RATE_LIMITS` (`composition/source-facts.ts`): the published free-tier
ceiling or, where none is published, a rate a universe-wide sweep sustains without throttling. The per-minute numbers are on the
[user page](../data-sources.md#limits). Why the non-obvious ones are what they are:

- `binance` 600: leads crypto `bars`, and crypto `quote` as default venue; the alert loop reads a quote per watched coin every
  tick. `okx` 600: published ceiling of 20 requests per 2 s per IP. `mexc` 600: the host grants 3,000/min (500 weight per 10 s at
  weight 1); matches its two siblings in the route. `binance-futures` 600: the sole `funding` route. `bybit` 600, `fred` 120:
  published ceilings.
- `cafef` 300: per-name, so a gap fill sweeps the universe. `vndirect` 300: broker endpoint swept universe-wide.
- `cafef-statements` 60: publishes none; a page of about 33 KB, asked only for a name whose newest quarter lacks cash flow.
- `vietcap-statements` 120: publishes none; a name costs three requests (four for a bank) and a refresh asks for about 120 names
  only when their reports are due.
- `nasdaq` 120: publishes none; a full sweep of the US board ran at about that rate without a refusal. `nasdaq-earnings` 60: the same host's calendar, which answered 15 reads in a row and eight at once without a refusal; a cold brief reads one page per weekday of three weeks, 15 in all, and the bucket's burst is a quarter of the minute, so 60 lets that read go out at once. `sec` and `sec-data` 200: SEC allows 10 requests a second per address across both hosts and blocks the address for ten minutes past it. Each bucket holds one token (`SOURCE_BURST_LIMITS`, instead of the default quarter-minute burst), so any one second asks at most 1 + 200/60 of each host, under 9 together.
- 60: `coinpaprika` publishes 10/s and 20,000/month; `coinlore` and `treasury` publish none (sweep-safe rate); `entrade`, `kbsec`,
  `vietcap` are broker endpoints; `google-news` is one search per instrument read; `hsx` one `supervision` read per refresh
  and board day; `rss` is shared across every feed the id serves; `ssi` is the `supervision` leg that carries HNX; `yahoo`
  serves gold `quote`/`bars` plus the fiat `fx` leg; `coinbase` is one pair per conversion.
- `vietcombank` 120: publishes none; a window is one request a weekday, at most 45, read only where `yahoo` and `coingecko` answered nothing. A 33-day window took 18 s through the pacer at 60 a
  minute and 2.7 s at 120. `vndirect-index` 60: one request an
  index (a page per 500 sessions) when the market refreshes its level bars.
- 30: `giavang` serves `goldBoard` and `goldBoardHistory` (history is the SJC bar only); `pnj` is the PNJ ring and the SJC bar when
  `giavang` does not answer; `vietcap-board` one board read is four requests; `vietcap-chart` per-name, the first provider that
  charts every HOSE index; `vps` per-name, the `bars` failover for the indices only it and `vietcap-chart` carry; `vps-board` two requests a
  universe refresh; `fred-csv`
  monthly commodity series; `alternative-me` one `sentiment` read per run.
- `cftc` 20: one weekly file. `sbv` 10, `nso` 10: publish none; one page / one monthly report.

**Every routed provider is paced, enforced at boot.** `assertEveryRoutedSourcePaced` refuses to compose with
`sources declare no rate limit: <ids>` when a routed id is missing from the table, so a route in one file and a limit in another are
caught there instead of as a 429 in production.

Three figures limit a burst rather than the quota that binds them, because a token bucket cannot express a day or a month: `bls`
(per day), `er-api` and `coingecko` (per month).

- None is near its allowance in ordinary use. `bls` is asked at most once a UTC day and not between releases, by the macro gate;
  `er-api` is last in the `fx` route.
- The numbers prevent a breaker storm spending an allowance in an afternoon. Set far above the real peak, they prevent nothing: a
  runaway at hundreds of requests a minute empties a monthly quota in an hour, whereas a figure near the peak leaves half a day for
  the breaker and a human to react.
- `coinmarketcap` (30) publishes no ceiling for its keyless subset and answers `1022` once an anonymous caller has used it up
  (measured recovering within a minute of going idle). The figure stops the burst, and the next provider covers a refusal.
- `coingecko` (10) takes an optional key (`COINGECKO_API_KEY`; the adapter targets a Demo plan of 10,000 calls a month) and has a keyless
  tier: a band shared per IP address, so it registers either way and the key only buys a steadier allowance. It sits last on the
  market-cap route, reached when the other boards have failed or a coin is past every window, and second on `fxHistory`.

The pacer treats an absent limit as unpaced, not zero. No built-in reaches that path but a plugin can, so a manifest omitting
`rateLimitPerMinute` gets `PLUGIN_DEFAULT_RATE_LIMIT_PER_MINUTE` (30). A limit of zero is a `ConfigError` (the manifest schema
requires a positive integer, and the pacer refuses a non-positive one): the wait formula divides by it and `setTimeout` clamps the
resulting `Infinity` to fire immediately, silently unpaced instead of never granted. Pacing is per source id, not per kind: one
bucket serves every kind the provider answers, because the provider counts requests the same way.

### 3. Per-request overrides

A `SourceRequest` may override these fields. They only tighten: the 35 s budget wraps every attempt and retry sleep (via
`AbortSignal.any`).

| Field | Effect |
|---|---|
| `attemptTimeoutMs` | replaces the 10 s attempt deadline |
| `maxAttempts` | replaces the 3-attempt cap |
| `businessMissStatuses` | statuses that mean "unsupported here" instead of "provider failed" |

`QUOTE_ATTEMPT_LIMITS` (exported from `transport/http.ts`) is added by the adapters on every quote path (`vndirect`,
`vietcap-chart`, `entrade`, `okx`, `binance`, `mexc`, `yahoo`) and by the `fx` reads of `coinbase`, `okx` and `coingecko`. A merge
is the opposite case: `resolveAll` waits on every leg, so a retry delays every provider in it. `fred`, `treasury` and `bls` use
`COMPLEMENTARY_ATTEMPT_LIMITS` (1 attempt, default deadline), capping the macro merge at its slowest leg's single deadline.

Every quote route applies the quote limits to **both** legs. A primary left on the bulk default does not make the read likelier to
succeed; it spends three attempts and about 31 s reaching the failover that one attempt reaches in 8 s. Against a healthy provider
the deadline is never close (VN quote reads sit at a 502 ms median, 732 ms maximum). It is deliberately not a per-source fact:
the same provider serves a bulk sweep and an interactive quote, and the deadline belongs to which is asked for (`yahoo` gets 8 s
for a quote and 10 s for a bar history in the same run).

### 4. Per-adapter provider ceilings

What one call may ask a provider for, owned by the adapter because it is that host's API contract:

| Source | Cap | What it bounds |
|---|---|---|
| `binance`, `bybit` | 1,000 | klines per request |
| `mexc` | 500 | klines per request - measured; the documented cap is 1,000 but the endpoint returns 500 however high `limit` goes |
| `coingecko` | 250 | universe rows per page - a coin ranked past it resolves by name, one symbol per call |
| `coinpaprika` | 750 | the resolution window, in one request; no symbol lookup, so a coin past it falls through to coingecko |
| `coinmarketcap` | 750 | listing rows per request - the whole ranked window in one call, which is why it leads; the keyless subset has no per-symbol row, so a coin past it falls to the next provider |
| `coinlore` | 100 | tickers per request - no symbol lookup, so it answers only its own window |
| `vndirect` | 500 / 4,000 | standard / market-wide page size (`DEFAULT_PAGE_SIZE` / `MARKET_PAGE_SIZE`). Offset paging over the market repeats some rows and drops as many others whatever the sort (one month of bars lost about 1,400 of 34,893 rows), so a market-wide window is never paged: one that fits a page is read whole, one that does not is read a day at a time, and a day that fills its page fails the read |
| `vndirect` | 50 | news records per request |
| `vndirect` | 50 | codes per `/v4/ratios/latest` batch (`RATIO_BATCH_TICKERS`) - no market-wide form, about 83 ms per code on a cold CDN cache: 200 timed out every run, 100 measured 8.3 s against `REQUEST_BUDGET_MS`, 50 answers in 4.3 s and still sweeps the universe in under ten requests |
| `vndirect` | 45 | days per market-read bar window |
| `vietcap` | 8 | trade-sides pages |
| `vietcap-board` | 600 | symbols per board request - about 2.4 KB per name decoded, so the whole list at once lands near 4 MiB against the transport's 2 MiB ceiling |
| `fred` | 10 | observations per series |
| `giavang` | 24 h | tolerated timestamp skew before a row is dropped |

Pagination spans tiers: the adapter names `pageSize`, the transport follows up to `MAXIMUM_PAGES`, and hitting it with a full last
page yields `source.truncated`.

### What has no cap

There is **no per-source daily or monthly request budget**, and no per-source breaker tuning, response-size cap or page ceiling
(those three are global). A free-tier key is protected by the per-minute bucket alone. Cost caps exist for LLM spend
([budgets](../budgets.md)), not provider calls, because calls are free at the tiers these adapters target.

## Failure taxonomy

Everything a provider can do to you has a name, and the name reaches the reader as a caveat. These are the ones the transport and
registry raise; adapters and markets add their own, all in `kernel/caveat.ts`.

| Code | Cause | Health effect |
|---|---|---|
| `source.timeout` | attempt or budget deadline spent | counts as a failure; a budget that expired while the call was still queued behind the pacer is returned as a timeout but not counted, because nothing was sent |
| `source.rate-limited` | HTTP 429 | counts; `Retry-After` opens the breaker immediately, and without it the request is not retried |
| `source.unavailable` | any other HTTP failure, or an unroutable target | counts |
| `source.breaker-open` | request refused before the network | none - it is the effect |
| `source.payload-rejected` | `parse` threw, or the body was not the declared schema | none, by design |
| `source.symbol-not-found` | a provider-documented status listed in `businessMissStatuses` | none - a property of the request |
| `source.empty-window` | the provider answered with nothing | none |
| `source.truncated` | pagination hit `MAXIMUM_PAGES` or the page-set budget with a full last page | none |
| `source.market-read-truncated` | a market-wide `vndirect` read whose page was cut short; it fails for every ticker sharing the read, because a prefix would replace a full window | none |
| `source.no-available-provider` | every routed provider was tried and none could serve the request | none - it summarizes the others |

Two distinctions:

- **A business miss is not an outage.** `businessMissStatuses` lets an adapter declare which non-retryable statuses mean "this
  request is unsupported here" - Yahoo's 404 on an unlisted coin pair. It resolves to `unavailable('unsupported')` and the next
  provider is tried. Yahoo's metals tickers resolve through a *total* table, so their 404 is a broken mapping and must read as a
  failure.
- **A caller's cancel is not a provider failure.** Both outcomes of an expired budget are decided from the signals, not from an
  error's name (`AbortSignal.timeout` rejects with `TimeoutError`): the caller's own abort rethrows and never touches the
  breaker; our deadline expiring means the provider was too slow.

## Caching

The caches are narrow, each justified by a measured cost.

**Settled bars** (`sources/settled-bars.ts`) - a read-through day cache wrapping a bars source. A day before today is settled and
never changes, so it is fetched once. It wraps `binance`, `bybit` and `mexc` only, because it needs a raw, UTC-keyed, continuous
series. An adjusted series (equity-vn) is restated backwards and must never pass through it, and continuity matters because
coverage is checked over calendar days: a market with weekends would never hit.

- Today's still-forming bar is dropped before anything reads it. Keeping it would make one window score differently minute to
  minute and date the evidence to a session nobody has closed. Consumers read bars as settled evidence and take the live price
  from `quote`.
- The cache serves the longest *prefix* of settled days it holds and refetches only from the first gap, so one newly settled
  day does not refetch the two hundred before it, which every name on a board would cost each time the UTC day rolls over.
- Days a provider answered by publishing nothing are cached as absent, but only the leading run: a listing has no bars before
  its first, while a gap further in could be a truncated response, and recording it as absent would shorten every later
  lookback. A page that reached the venue's row ceiling (`binance`, `bybit`, `mexc`) may have lost one end of the window, so
  it marks no lead days absent.
- Cached rows carry `freshness: 'cached'` in provenance. The key is market-qualified, because one ticker can name a different
  instrument on each market a source serves. Bound: 8,000 entries, LRU.

**Macro** (`markets/macro-cache.ts`) - one merged macro read per region and day, shared by every market that scores against it
(gold from several capabilities, VN equities from another), all asking the same `(region, day)` question. The slot holds the
in-flight promise, so callers arriving together share one fan-out. It holds two entries (today and the adjacent day, for a run
crossing midnight). A failed or aborted read clears its own slot, and so does a read in which any provider did not answer: the
day's first pass runs before the US series publish, and only a complete read is served to later callers.

**Index reading** (`kernel/market/index-reading.ts`; `vndirect` serves `indexValuation`, `vndirect-mkw` serves `indexContributors`; the VN market publishes both as capabilities, `hasIndexes` on `/v1/markets`).

*Valuation* is stored, never read in a request: `refreshIndexValuation` (`markets/equity-vn/refresh/index-valuation.ts`, run at the end of every VN refresh pass, outside the evidence kinds, so a replayed pass still retries a read that failed; it reports as its own `index-ratios` kind, never stored as an attempt, and a failed read or write marks that index missing instead of failing the refresh) asks the provider at most once per index and UTC day (the write instant of the P/E point is the check; `force` skips it), reads one window of seven ratio codes from `fromDay` (five sessions back) and keeps the newest day that has both multiples.

- One `series_points` row per index, ratio and day, id `index-ratio:<INDEX>:<ratio>`, day the provider's `reportDate`, the daemon's own history from then on; no migration.
- `series_points` is swept after `history_days` (1095 by default) and never below `HISTORY_FLOOR_DAYS.macroSeries` (about 500), so the default covers a one- and three-year comparison against its own history, and a five-year one needs `history_days` raised (the five-year averages shown today are the provider's, with no backfill).
- `createIndexValuation` reads the latest stored point of each ratio and builds the reading; a failed refresh leaves the last one, and one older than ten days carries `source.stale-cache`.
- ROE is `P/B / P/E`, derived.
- The provider files no above-mean shares for VN30, so the same pass counts the stored VN30 constituents (`indexTier`) above their own 50- and 200-session means on the ratios' day (`aboveMeanRatios`, from each name's stored closes and day columns) and stores them under the same series ids.

*Contributors* are never stored: `createIndexContributors` (`markets/equity-vn/tape/index-contributors.ts`) keeps one slot per index (three in all).

- While the session trades a slot is good for `LIVE_CONTRIBUTORS_TTL_MS`; once the tape has settled (`isTapeServing`) it is read once and kept until the next open, keyed by the settled day.
- Callers share one in-flight read under its own timeout, because the read must not be tied to whichever caller arrived first; a failed read answers with the held slot and `source.stale-cache`, or the failure when none is held.
- The feed's `point` is dropped below `MINIMUM_CONTRIBUTION_POINTS` (0.005, as the provider's own widget does), and each side lists the top `CONTRIBUTORS_PER_SIDE`.

**Macro gate** (`sources/macro-gate.ts`) - fronts every `macro` source that declares a `MacroSourceProfile` (`MACRO_SOURCE_PROFILES` in
`source-facts.ts`: `bls`, `fred`, `treasury`, `vndirect`; a plugin declares none and is read as before). `gateMacroSource` wraps the
source at registration, so failover (`resolve`) and the merged read (`resolveAll`) both pass it. The last good read is stored per
source and series in `series_points` under `<source>:<series>` (the observation day, the value and the write instant; no
migration). On each fetch:

1. Stored and written the same UTC day, or `cadence` is monthly and the stored observation is already the newest period a print can
   describe by today (`lagMonths` back, one more before `releaseDay`): serve the stored reading, `freshness: 'cached'` with its real
   `fetchedAt`, no HTTP. A stored read missing a series the profile names (one added since the last write) is
   asked for once that UTC day before it is served as it stands.
2. Otherwise fetch. An answer is written back (`replace`); a failed write is logged (`trading.macro_read_unsaved`) and never fails the
   read, as an unreadable store is (`trading.macro_read_unreadable`).
3. A refusal or failure serves the stored reading with its observation date and no caveat, while the newest observation is within
   `staleAfterDays`; with nothing stored or past it the failure stands and its caveat is shown.
4. A refusal carrying `source.quota-exhausted` is kept in memory until the UTC day turns: later reads that day skip the HTTP
   call and answer as step 3 does, from the stored reading or with that same refusal. Nothing extra is written to `series_points`.

The profile is the whole per-source surface: `series`, `cadence` (`daily`, or `monthly` with `releaseDay` and `lagMonths`) and
`staleAfterDays`. `bls` declares monthly, release day 10, lag 1, stale after 120 days; `fred` and `treasury` daily and 10 days (a
weekend plus a holiday); `vndirect` daily and 180 days (the deposit rate moves a few times a year). A daily allowance spent at `bls`
answers with the distinct `source.quota-exhausted` code instead of `source.rate-limited`.

**Universe** (`sources/adapters/crypto-universe.ts`) - one ranked board read per hour of work (`UNIVERSE_ROWS_TTL_MS`). A ranked
board reorders by a few places an hour and every quote and symbol lookup reads the same sweep. Five minutes cost one 750-row
listing per screen and tripped CoinMarketCap's unstated ceiling in bursts. Rows keep their own observation time, so nothing
reads fresher than it is.

**Market read** (`sources/adapters/vndirect/market-read.ts`) - a refresh sweep asks `vndirect` for one ticker at a time over the
same window, while the provider serves a whole market per query, so the first caller reads the window and every later one takes
its slice. The single slot slides forward on each hit (60 seconds idle) and cannot outlive five minutes. A failed read is each
caller's own failure rather than a fallback per ticker, which would turn one provider failure into one request per name.

Beside the caches, `resolve` and the HTTP transport (`sources/transport/wire.ts`, identical GETs only) share one in-flight read
between identical requests (`sources/coalesce.ts`), whatever signal each caller holds. The shared read runs under its own signal,
which aborts only once every caller waiting on it has aborted; a caller that aborts is rejected alone. The entry is dropped the
moment it settles, so nothing is answered from an earlier read; it only stops candidates scored together from each downloading the
same market-wide board, and two markets reading one macro series at once from each spending a call of its quota.

## How trading features use sources

Nothing outside `trading/` touches an adapter, and almost nothing inside it touches the registry:

```text
CLI / channel / agent tool
  -> feature          (features/market-data, brief, suggestion, portfolio, alerts)
    -> market capability   (markets/<ref>/..., reached through MarketRegistry)
      -> SourceRegistry.resolve | resolveAll
        -> Source.fetch -> SourceHttp -> provider
```

A market receives the registry as `MarketDeps.sources` (`markets/deps.ts`) and nothing else that reaches the network. Markets get
no logger and no clock; every instant arrives in a request, which keeps a capability testable and its results attributable.

Holders besides a market capability, each for a reason the market cannot serve:

- `runTapeNews` (`features/market-data/context.ts`): the macro tape prices every market and belongs to none.
- `createFxRates` (`features/market-data/reads/fx.ts`): valuation and the ledger both convert currency and neither may hold a
  registry, so the seam is `FxRates.convert`. Copy this pattern when a non-market feature needs a provider read: a consumer-side
  interface naming the operation, not the registry.
- The macro-extract job (`features/market-data/macro-extract/tick.ts`): reads `statReports`, which belongs to no market.
- Themes (`features/themes/evidence/`, `features/themes/chain/`): read `commodityPrices` and `valuationRatios` through a
  `Pick<SourceRegistry, 'resolve'>` view.
- Composition: builds it, wraps it so every `news` read is archived (`wiring/composition/news-archive.ts`), and builds
  `macroCache` over it.

### Capabilities are the feature-facing contract

`MarketCapabilities` (`markets/types.ts`) is a partial map over `MarketCapabilityMap`: `quote`, `bars`, `overview`, `events`,
`news`, `screen`, `sectors`, `sentiment`, `funding`, `recommendations`, `accounts`, `flows`, `tradeSides`, `statistics`,
`macroRisk`, `basis`, `brief`, `refresh`, `staleKinds`. A feature reading a capability the market does not publish gets
`market-data.kind-unsupported`, not a method that throws. Most results are `SourceResult<T>`, so caveats and provenance reach the
rendered line without a second vocabulary; the capability adds quote unit, currency, session state and the `asOf` day.

### Which market a read goes through

None of the rules is registration order:

| The caller gave | Resolution | Owner |
|---|---|---|
| a bare ticker | `resolveInstrument` qualifies it through the registry; an unknown or ambiguous name becomes `market.ticker-unknown` (which names the markets it was searched in) / `market.ticker-ambiguous`, never a fallback market. One exception: on a read the operator typed (`/price`, `/suggest`, `market_price`), a symbol two markets list settles on the side they hold or watch, and the answer names the other market (`market.ticker-also-listed`), asked from each market's stored listing or ranked board only (`boardOnly`), never a per-symbol lookup; `/record` and `/update` never take it. Before any of that the registry drops a market whose segment the operator switched off (a venue holds it) and where nothing is held or watched (`OperatorUse`, `wiring/composition/operator-use.ts`), so a bare ticker never reaches it; an explicit `market:ticker` still does | `features/market-data/resolve.ts` |
| a ticker a stored market should list, while that market's listing is empty | `detectListingMiss` answers `market-data.universe-empty` naming the market. On a read the operator typed (`operatorRead`) the registry waits once for that market's first load through `marketData.ensureListing` (until its first kind lands, which is the listing in both stock markets, or the `ensure` first-load budget runs out) and resolves again, even when another market's listing already missed the name; a slow or failed load rides along as its own caveat. A market named outright is loaded even while its segment is switched off. A write (`/record`, `/update`) and a stored-only ask never wait | `markets/resolution.ts` |
| a bare ticker the operator typed, while some segment is switched off | the switched-off markets are never searched; `withSwitchedOffNote` adds `market.switched-off`, naming those whose `candidacy` allows the ticker with the prefix and the `/profile enable` that reach one. A name a stored listing confirmed gets none. On a resolved name it rides as `unavailableCaveats`, so only a read that comes back empty prints it | `markets/operator-use.ts` |
| a market ref | `requireMarket`, which throws naming every registered id | `features/market-data/market-data-run.ts` |
| nothing, on a market-scoped command | the owner of `[locale] region`: `markets.regionOwner(config.defaultRegion)` | `markets/registry.ts` |
| a region, for a regional read | `markets.regionOwner(region)`, whose macro capability publishes the region's composite | `markets/registry.ts` |
| a region, for a read every market in it contributes to | every market in the region that publishes the capability, merged (curated news) | `features/market-data/context.ts` |

A region can hold several markets (`vn` has domestic gold and VN equities), so taking the first would make the answer depend on
registration order: `/overview` would show domestic gold's global-only macro under a VN heading while `/brief`, `/rebalance` and
`/suggest` gate on the VN-adjusted one, which only lowers the band. The region-owner default is why `/screen`, `/price` and
`/suggest` take the market as an optional trailing word. `ownsRegion` is checked at boot: a region with no owner or two is a
`ConfigError`. A region whose owner publishes no calendar contributes nothing and the market stays required.

### Two read shapes: live, and stored evidence

**Live reads** hit a provider on every call, where the number is the answer and staleness is the failure: `quote`, `tradeSides`,
`news`, `sentiment`, `funding`, `fx`, `goldBoard`, `sessionQuotes`. They carry the quote SLA where a person waits.

**Stored evidence** goes through a refresh sweep. A market's `refresh` capability resolves its kinds from the registry, validates
the whole scope and writes it to `MarketDataStore`; features read the store. The swept kinds are `REFRESH_DATA_KINDS`
(`kernel/market/refresh.ts`): `instruments`, `bars`, `fundamentals`, `flows`, `macro`, `accounts`, `premium`, `index-ratios`.
`foreignRoom` and `indexMembership` resolve inside the universe refresh, because they only mean something attached to the listing
set being replaced. A screen cannot issue one live request per name, and evidence must be stable across a session.
The membership read runs under its own short budget (`MEMBERSHIP_BUDGET_MS`, 5 s) and is canceled past it, because a basket label is
never worth holding the universe for; the universe then settles without it, keeps the stored tiers (none on a first load) and carries
`source.index-membership-unavailable`. Daemon and browser alike. A US `macro` pass stored without some drivers names them in `missingTargets` (a series no source serves is no target), and the next refresh past `US_MACRO_REPAIR_COOLDOWN_MS` runs the kind again, because the brief reads the stored composite and would print the gap until the next session.

- **Provenance is persisted with the row.** A `BarRecord` carries the `sourceId` and `fetchedAt` of its fetch, so a suggestion
  names the provider that published its latest bar, not the one routed today. One stamp per factor, not per bar.
- **Scope replacement is atomic.** `replaceInstruments` swaps a market's whole universe or none of it; a partial write would
  delist every name the provider omitted.
- **A rejected payload is a rejected target, not an empty result.** The evidence path turns a missing or inadmissible row into a
  per-instrument rejection carrying the caveat.
- **Retention is derived.** `MarketManifest.evidenceSessions` says how much history a market's factors read and the retention
  sweep sizes itself off the largest.
- **`staleKinds` decides what a refresh refetches**, because only the market knows each kind's cadence (a listing weekly,
  fundamentals every few sessions). A stored attempt must first pass one test: the day it claims must have settled by the time
  it was written, or a pass inside the settle gap pins the kind to a tape still forming.
  A full VN `fundamentals` pass that lands fewer new snapshots than `FUNDAMENTALS_LANDED_SHARE` of its targets (ratios restate in a weekly batch, so a pass that finds nearly every name already stored ran before it) settles `fresh` and writes no attempt, so the next run asks again.
- **A failed attempt is judged by status, not by `staleKinds`.** The stamps (`attemptedAt`, `asOf`, `coveredFrom`) of a pass that settled `unavailable`, `partial` or `retained` read as current, since it is the newest pass. `buildStaleCaveats` (`features/market-data/ops/ensure.ts`) therefore reads the status from the same attempt rows the stale check loads (one query, no second table) and states `market-data.refresh-failed` with `{ kind, asOf }` for every kind whose latest attempt settled `unavailable` or `retained` (`FAILED_STATUSES`; `partial` is left out, since a wide board where a few names are never served settles partial on every pass); that kind is left out of the `market-data.evidence-stale` date, so it is reported once. `asOf` is the session the failed attempt stood for, not the day of what is stored, so the caveat says the data is no newer than it. A later attempt that succeeds replaces the row and ends the caveat. A kind that throws, or is refused before any target exists, writes no row and so no caveat.
- **Kinds run in stages.** `equity-vn` runs `bars`, `fundamentals` and `flows` together, then `macro`, then `accounts`: the
  last two read the cross-section the first three rewrite. A stage settles every kind before the next starts, so a kind that
  throws never leaves a sibling writing after the refresh failed. Each kind result carries `elapsedMs`, logged on
  `trading.market_data_refreshed`.
- **The VN board is read one name at a time.** `loadCrossSection` (`markets/equity-vn/evidence/cross-section-cache.ts`) reads a name's bars and flows, reduces them to a compact `NameEvidence` (the gates it fails, the figures every factor reads, the close and day columns the breadth readers count by day) and folds them into the market's per-day totals before it reads the next, so no name's raw bars outlive its turn, and of its flows only the newest few sessions stay, which the session's flow totals read. A reader that needs a figure the evidence does not hold adds a field to the builder in `factors/name-evidence.ts`; it never asks for the bars back.
- **`accounts` keeps the names it screened.** Which names a report can act on comes from the screened board, and reading
  the board is a whole-population pass. The names are stored per market in `screened_names` with the session they were read
  for and a stamp of what the screen reads: the stored evidence (newest fetch and row count of bars and instruments, newest
  fundamental; flows and accounts feed no gate), a digest of the exchange's supervision lists, the read the board takes
  when it is rebuilt (one per refresh and board day), and a digest of the gate policy (`SCREEN_POLICY_DIGEST`, derived
  from the gates and thresholds themselves). A pass reuses the names only while the session and the stamp all match, so a
  restart that replays every earlier kind skips the pass, while a write by any earlier kind, a change to a supervision
  list or to the gates, a new session or a forced run reads the board again. The held names are always added fresh.

Crypto is the exception: `markets/crypto/screen-run.ts` ranks straight off `marketCap` and `bars` reads with no store, because its
universe is one ranked request rather than a swept board.

### Fan-out is bounded at the feature, not the transport

The pacer bounds requests per provider per minute, not how many a feature starts:

| Bound | Value | Where |
|---|---|---|
| quote board items / concurrency | 12 / 4 | `SURFACE_LIMITS.maximumQuoteBoardItems` (`trading/surface-limits.ts`), `reads/quote-board.ts` |
| screen quote concurrency | 4 | `features/market-data/market-data.ts` |
| statistics concurrency | 5 | `reads/statistics.ts` |
| alert evaluation concurrency | 4 | `features/alerts/alerts.ts` |
| candidate / valuation concurrency | 5 | `features/portfolio/candidates.ts`, `folds/valuation.ts` |
| suggestion batch concurrency | 5 | `wiring/config-defaults.ts` |
| VN evidence source / factor evidence concurrency | 5 / 8 | `markets/equity-vn/policy.ts`, `markets/equity-vn/factors/factors.ts` |
| crypto source concurrency | 10 | `markets/crypto/policy.ts` (`screen-run.ts` and the bar sweep) |
| calendar names / concurrency | 40 / 5 | `SURFACE_LIMITS` |
| screen candidates / news items | 50 / 50 | `SURFACE_LIMITS.maximumScreenCandidates`, `.maximumNewsItems` |

**A cap is not a ranking**: a name cut by a cap is explained with `market-data.universe-truncated`, not silently missing (the
watchlist pulse is the worked example, in [Trading](../trading.md#the-pulse-reads-live-twelve-names-at-a-time)). And **the pacer's
cost is paid per provider, not per market**, which is why a crypto screen bounds itself in flight: an unbounded one would starve a
concurrent suggestion of the same provider's tokens.

### What a feature does with a failure

Features never turn a `SourceResult` into an exception.

- **`unavailable` renders as an absent section** naming the reason and the ids attempted. The `etf-flows` section of `/overview crypto` reporting
  `unavailable` is the designed behavior of an unrouted kind.
- **Caveats accumulate upward** and dedupe once per message: ready sections hoist theirs to one list, a *failed* section states
  its own.
- **A best-effort read propagates its caveats instead of collapsing to absent**, so an outage does not read as a closed session.
  The VN intraday breadth block returns `{ breadth?, caveats }` and the overview concatenates them.
- **A non-finite or missing value becomes a caveat, never a zero row.**
- **The pipeline degrades rather than guesses**: [Trading](../trading.md#the-suggestion-pipeline).

An agent calls a tool, the tool calls a feature, the feature reads the store or a capability. The market-data tools describe
themselves as answering from "our own sources" or filings store: a number the agent quotes went through an adapter, a schema and
a provenance stamp.

## Security invariants

- **Hosts are pinned.** An adapter names a provider-relative path; the origin comes from the boot-validated endpoint list. A
  `SourceRequest` cannot express an absolute URL.
- **Feeds are allowlisted.** `feedId` selects from the code-owned `RSS_FEEDS`; `path` and `query` are ignored on that path, and a
  feed outside the map is never fetched.
- **Secrets stay in the outbound request.** Never in provenance, a summary, a log line or a config file. `formatErrForLog`
  scrubs what is logged.
- **POST is a read.** `jsonBody` exists for providers with no GET equivalent, only for reads: the retry policy replays the
  request, so a body that mutated anything would replay too.
- **Bodies are capped** at 2 MiB unless the adapter declares its own cap, and non-2xx bodies are discarded by the core HTTP seam, which is why only a
  provider-documented *status* can mark a business miss.
- **Fetched text is sanitized** before it reaches an agent: `normalization.ts` runs the prompt-injection scan and raises
  `source.content-sanitized` rather than passing markup through.

## Plugin sources

A plugin adds a provider with `sources.ts` at its root. Presence is the declaration, as with `agents/`, `workflows/` and
`skills/`; there is no manifest section, and the module exports its own facts. The user-side view is
[Extending](extending.md#plugins).

```ts
export const manifest = {
  id: 'acme',
  endpoint: 'https://api.acme.com/v1',
  rateLimitPerMinute: 60,
  credentialEnv: 'ACME_API_KEY',
  routes: [{ kind: 'bars', scope: 'equity-vn' }],
}

export function createSources(kit) {
  return [kit.define({ kind: 'bars', covers, request, parse })]
}
```

- **The module imports nothing.** A user file cannot resolve runtime specifiers inside a compiled binary, so the toolkit arrives
  as an argument: `kit.define` is `createSource` with the module's id and a *pinned* transport already bound, `kit.ok` is
  `parsedSource`. A plugin can neither claim another provider's id nor reach another host through the shared client: every
  request is checked against the manifest origin, and `feedId` is refused outright (`sources/plugin-module.ts`).
- **Request specs only.** `kit.define` rejects a loaded spec.
- **Requires `plugins.allow_code = true`**, separate from `allow_untrusted`. Running a plugin's code grants it everything the
  process can do; the declared endpoint constrains an honest plugin, not a hostile one. `allow_code` is the consent boundary.
- **A plugin is never tried first.** Merged routes put every first-party id ahead of every plugin id for the same scope. A plugin
  may open a scope no built-in serves or stand behind one that exists. An id already owned by a built-in, or claimed by two
  plugins, is dropped.
- **Failures are contained.** An unreadable module, a throwing import, a 5-second import timeout (`IMPORT_TIMEOUT_MS`), a bad
  manifest, an id collision, or a defined kind its routes do not cover logs `trading.plugin_source_skipped` and drops that
  plugin. Boot continues. Modules import sequentially, because a module executes on import and boot should not run several
  unknown modules at once.

## Adding a first-party source

1. Write `sources/adapters/<provider>.ts` exporting `<PROVIDER>_DEFAULT_ENDPOINT` and
   `create<Provider>Sources(options: SourceAdapterOptions): readonly RegisteredSource[]`, one `createSource` call per kind.
2. Add the endpoint to `SOURCE_ENDPOINTS`, a rate to `SOURCE_RATE_LIMITS` (composition refuses a routed id without one), and a
   variable name and its `adds` catalog line to `SOURCE_CREDENTIALS` if it needs a key.
3. Spread the factory into `createBuiltInSources` (`composition/source-facts.ts`).
4. Give every `(kind, id)` a position in `SOURCE_ROUTES`. Registration throws without one.
5. If it introduces a caveat code, add it to `kernel/caveat.ts` with its severity, and its copy to both `en.json` and `vi.json`.

## Considered and rejected

- **Declarative source routing in `plugin.toml`.** A route asserts that an adapter can address instruments in a market, a
  capability only its code has. A route without the symbol mapping fetches the wrong instrument and stores it as evidence,
  silently.
- **Operator-declared custom sources with a field mapping.** `Candle.at` is a trading day while most providers return epoch ms,
  so any real provider needs a conversion; adding conversions to config is writing a language in TOML.
- **Per-market source folders.** Sources are shared (`vndirect` serves VN equities and VN macro, `yahoo` serves gold and FX), so
  no market owns them.
- **Ranking providers by recent success.** See [Health demotes, it never promotes](#health-demotes-it-never-promotes).

## US sources

`nasdaq-earnings` reads `/api/calendar/earnings?date=` one day per request, because the per-symbol analyst endpoint answers in prose. A page has three empty shapes, all with `rCode` 200: `data.rows` null (a weekend, which the adapter does not ask for), `data` null with `bCodeMessage` code 1002 (a day past the five weeks the calendar fills, which also reads as no rows), and, for a bad date, `rCode` 400 with code 1011, which is refused as a payload it cannot read. A parenthesised EPS (`($0.16)`) is a loss, an empty one or `N/A` is no forecast and not a zero, and `time-not-supplied` leaves the timing absent. Only today to `EARNINGS_LOOKAHEAD_DAYS` is asked. Pages are cached per day (`createCachedReader`: bounded to the lookahead, a load shared by concurrent callers, a failure never cached), and any page error fails the whole read, with no further page asked once one has failed, so a missing day cannot read as no report; the events merge then keeps the other providers' rows and the source caveat. `nasdaq` loads the listing in four requests (the whole stock list is 2.19 MB against the 2 MiB response cap, so it is asked per exchange) and treats the body's `status.rCode` 400 as a missing symbol, because the HTTP status is 200. The stock list also holds each company's warrants, rights, notes, bonds, units and preferred depositary shares under their own tickers, each carrying the parent's market cap, so a stock row is dropped when its own name says it is not a share (`NON_COMMON_NAME_MARKERS`); "depositary shares" alone marks a preferred, but American or global depositary wording rescues only that marker, so a warrant over American depositary shares is still dropped; American depositary shares, partnership common units, class shares and common stock are kept, and the fund list is not filtered. A symbol with no history answers `tradesTable: null`, read as an empty series. `sec-data` reads company-wide XBRL frames: flows from `CY<y>`, balance-sheet instants from all four `CY<y>Q<n>I` frames (each kept only for the fiscal year that closes on its date, so a June or January year end gets its own balance sheet, not December's), and the cover-page share count from `CY<y>Q4I`. Seven years are read: six reported ones for the five-year trend, plus the year in progress. A frame keeps one fact per company, so a 52/53-week filer whose years end on either side of a half-year boundary (Sysco: 2023-07-01 then 2024-06-29) loses one of them; for each company with an interior gap, at most 25 per read, the missing years are read back from the company's own concept history (`companyconcept`, annual-report facts only) and a failed read leaves the gap. A company no frame answers at all (the frames hold only US GAAP facts in dollars, so a foreign issuer is in none) is read from `companyfacts`, one request each, largest first and at most 150: `ifrs-full` tags where the filer uses them, else `us-gaap`, from 10-K, 20-F and 40-F facts, in the currency of its newest year (years filed in another are left out), counted published 120 days after the year end. The report carries `reportingCurrency`; the US accounts refresh converts every money line at the latest `fx` rate before storing and drops the field, and a currency with no rate leaves its reports out with the fx caveat. `coinbase` converts its dollar products to USDT through `USDT-USD`, dropping a bar day with no peg close.

## Source map

- Contract: [kernel/source/source-result.ts](../../../src/trading/kernel/source/source-result.ts), [kernel/caveat.ts](../../../src/trading/kernel/caveat.ts)
- Routes and registry: [sources/routes.ts](../../../src/trading/sources/routes.ts), [sources/registry.ts](../../../src/trading/sources/registry.ts)
- Adapter factory: [sources/define.ts](../../../src/trading/sources/define.ts), [sources/adapters/](../../../src/trading/sources/adapters/), [sources/rows/](../../../src/trading/sources/rows/)
- Transport: [sources/transport/http.ts](../../../src/trading/sources/transport/http.ts), [pacer.ts](../../../src/trading/sources/transport/pacer.ts), [health.ts](../../../src/trading/sources/transport/health.ts), [http-failure.ts](../../../src/trading/sources/transport/http-failure.ts)
- Caches: [sources/settled-bars.ts](../../../src/trading/sources/settled-bars.ts), [sources/coalesce.ts](../../../src/trading/sources/coalesce.ts), [markets/macro-cache.ts](../../../src/trading/markets/macro-cache.ts)
- Composition and facts: [wiring/composition/source-facts.ts](../../../src/trading/wiring/composition/source-facts.ts), [wiring/composition/source-registry.ts](../../../src/trading/wiring/composition/source-registry.ts)
- Browser route set: `toBrowserRoutes` in [sources/routes.ts](../../../src/trading/sources/routes.ts), `BROWSER_REACHABLE_SOURCES` in [source-facts.ts](../../../src/trading/wiring/composition/source-facts.ts), [scripts/research-browser-cors.ts](../../../scripts/research-browser-cors.ts), hosts for the policy in [wiring/composition/source-hosts.ts](../../../src/trading/wiring/composition/source-hosts.ts)
- Plugin sources: [sources/plugin-module.ts](../../../src/trading/sources/plugin-module.ts)
- Freshness rule: [markets/calendar.ts](../../../src/trading/markets/calendar.ts), [markets/live-reading.ts](../../../src/trading/markets/live-reading.ts), [markets/stored-quote.ts](../../../src/trading/markets/stored-quote.ts)
- Macro extraction: [features/market-data/macro-extract/](../../../src/trading/features/market-data/macro-extract/)
- `/sources` rendering: [features/market-data/render/sources.ts](../../../src/trading/features/market-data/render/sources.ts)
