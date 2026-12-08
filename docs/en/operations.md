# Recurring work

Three kinds of work repeat on their own. When something did or did not run, first work out which
kind it was. The answer is usually right there.

| Kind | Who creates it | Where it lives |
|---|---|---|
| **Built-in loops** | The daemon, always | Fixed. One cadence is tunable |
| **Scheduled jobs** | You, with `schedule add` | The database, so they survive restarts |
| **Heartbeats** | A `HEARTBEAT.md` in an agent workspace | A file the daemon scans |

All three run through the normal agent engine, with the same budgets, model limits and tools. The
difference is approval. A scheduled job with a channel target can stop and ask you. A heartbeat never
can, because nobody is watching.

---

## Built-in loops

They start when `openalpha start` brings the daemon up and stop when `openalpha stop` takes it down.
Each loop waits, runs, and only then works out its next wait. So a slow run never overlaps itself. A
run with nothing to do returns at once.

| Job | Cadence | What it does |
| --- | --- | --- |
| `trading.alerts` | 60 s | Sends armed alerts, then arms exit and screener alerts against your book. A held name with no plan gets a levels-only plan. Sending comes first, so an alert armed on a run goes out on the next. |
| `trading.outcomes` | 12 h | Resolves pending suggestions against settled bars and updates the track record. |
| `trading.macro-extract` | 12 h | Reads Vietnam statistics-office reports and matching press into stored macro series, newest unread months first, 24 months back. At most 3 reports and 3 press items per run. A month not yet published costs a request, not a model call. A document the model cannot read, or with a figure that fails the quote check, is read again on later runs, at most 3 reads in all. |
| `trading.theme-outcomes` | 12 h | Measures `/themes` stock reads that reached 3, 6 or 12 months against VN-Index. No model call. |
| `trading.briefs` | 60 s | Sends morning briefs that are due. This is a check; the send time is `[trading.briefs] send_time`. |
| `trading.exits` | 60 s | Matches take-profit and stop-loss orders resting at the exchange against your ledger and records fills. An exit the exchange denies for five minutes straight is treated as gone. Runs only for a venue with exchange keys. |
| `trading.intents` | 5 min | Settles orders the book already holds; the rest wait for `/trade reconcile`. Same condition as `trading.exits`. |
| `trading.refresh` | after each market's close, 12 h at most | Refreshes market data for every market you still use and logs what degraded. Then it captures each market's factor board once its session settles and scores earlier boards that reached the end of their window. It also writes the day's portfolio snapshot (value, cash, net deposits). If a holding has no price, the snapshot is skipped and `trading.nav_snapshot_skipped` names the instruments; any other failure logs `trading.nav_snapshot_failed`. No model call. |
| `trading.intraday` | your send times | Sends the intraday report. **Off until `[trading.intraday] send_times` names a time.** |
| retention sweep | 6 h | Deletes rows past `[retention] days` / `history_days` / `inbox_days`, workspace temp files, old caches in each agent's shell home (`run/.cache`, `run/.npm`, `run/.bun/install/cache`, `run/.local/share/Trash`; `doctor` warns when an agent's `run/` passes 2 GB), and log folders of agents you no longer configure. Takes the daily SQLite backup into `backups/daily/` when the newest is about a day old (`daily_backups`; PostgreSQL skipped). Also runs once at boot. |
| workflow check | 30 s | Fires workflows that have a cron trigger. A pass that cannot finish, offline included, replays its window, so no trigger is lost; one that waited past `late_grace_ms` is skipped, as for a cron job. |
| heartbeat check | 30 s | Scans each workspace's `HEARTBEAT.md`. |
| schedule check | 30 s | Looks for scheduled jobs that are due. |

With the API on, the app shows these loops, plus any a plugin adds, on one board of background work.
For each loop you see:

- its name in plain words;
- how often it runs, where it keeps a fixed pace;
- when its last pass began, and the last error if that pass failed (the next good pass clears it);
- when it runs next, and whether it is working now.

The morning brief and the intraday report show when they are next due. The board lives in memory, so
after a restart each loop shows nothing until its next pass.

### When market data refreshes

`trading.refresh` does not run on a plain timer. It runs at the earliest of:

- shortly after each market's session closes, once the day's trading data is final;
- 90 minutes before each market's open, so briefs and screens read warm data (the earliest brief goes
  at 08:15, before a 09:00 or 09:30 open);
- the configured interval, which is only a ceiling.

A market that never closes, such as crypto, refreshes at the UTC day rollover. Anchors within 60
seconds of each other merge into one run.

At boot, the refresh loop's first pass is the first refresh. It runs beside the other parts as they
start, so the office page and the chat are up within seconds:

- For up to a minute after the start, market data may still be filling in, so a chart can look thin
  until it lands.
- The loops that read market data (alerts, outcomes, macro extraction, theme outcomes, briefs and
  the intraday report) wait for that pass to end, however it ends, before their first pass, up to
  60 seconds. A provider that never answers cannot hold them longer: they start with a warning
  (`trading.boot_refresh_timeout`) and the pass finishes in the background. Chat, the scheduler,
  the channels and the maintenance loops never wait for it.
- With no network at boot, the loop waits for the network, so the loops that wait for it start after
  the 60 seconds.
- A provider, storage or channel failure in that pass is only a warning (`trading.tick_failed`),
  and the loop carries on with its schedule. Any other error stops the refresh loop alone, with a
  notice, and never the daemon.

Each of these passes, the boot one included, shows on the office page just as a typed `/refresh`
does, as one run in the running list. The stock keeper works in the data store, with progress on the
wall monitor. The header counts it once, as running; the refresh loop still reads as running in the
automatic jobs list. Once it ends, Activity lists it as "Data refresh", from "a schedule" (marked
stopped or failed when it did not finish). It calls no model, so its row shows no cost and no AI
calls.

A pass shows from its first fetch. So a pass with no market in use, or one that finds every market's
data still fresh, shows nothing at all.

If a run leaves any data kind `unavailable` (nothing fetched at all), it retries after 2, 4, 8 and 16
minutes, never past the next anchor. A fifth failure hands back to the anchor, and the ladder starts
over. A run that only fell short (`partial`) just waits for the next anchor. The missing names are
repaired on their own cooldown.

Every run logs one `trading.market_data_refreshed` line with how long each market took. A market
that loads several kinds also gives the time of each kind, so a slow refresh points at its own cause.
The same line carries `memory`, what the process holds in bytes: `rssBytes` is the memory it holds
in the machine's RAM right now (resident), `peakRssBytes` is the most it has held since it started,
and `heapUsedBytes` is the part used by live data (heap).

### What you can tune

- One cadence: `[trading.refresh] interval_ms`, defaulting to the 12-hour ceiling above.
- Retention: `days`, `history_days` and `inbox_days` under `[retention]`.

Everything else is fixed. Keys and defaults: [Configuration](configuration.md#trading). Each run
handles 50 rows, except `trading.macro-extract` at 3, because each of its items is a model call.
Restart the daemon after changing any of these.

### When a run throws

| Failure | Result |
| --- | --- |
| Storage, channel or LLM error, or a budget or rate stop | Logged as `trading.tick_failed` (warn) and retried on the next run. The outside world being unreachable is what the next run is for. |
| A model key not set yet | Logged once as `trading.tick_key_missing` (warn), again only after something else was logged, and retried on the next run. |
| Anything else: a validation failure, a broken invariant, a misconfiguration | That loop is quarantined and the rest keep running. It is logged as `trading.loop_quarantined` (error) and you get a notice naming the loop in plain words. The loop restarts after one hour, at most three times; the next failure leaves it stopped until the daemon restarts, and the notice says so. A loop that runs a full day before failing again gets its three restarts back. |
| Cancel | You stopped the daemon, or stopped the pass's run on the page. Not a failure. A stopped run ends only that pass; the next one runs on schedule. |
| No network (a closed laptop's background wake) | The run is skipped, not failed. `trading.tick_offline` (warn) is logged once per offline stretch, then the network is re-checked every minute. Nothing burns a delivery attempt or trips a source breaker; the overdue run goes once the network is back. |
| Retention sweep fails | Logged as a warning; the next sweep tries again. |

Trading loops start after channel delivery is attached, so an alert on the first run has somewhere to
go.

### When a key is missing

`openalpha start` still starts without an AI key, a web search key, an MCP server's variable, the API
token or a channel's bot token. It prints one warning per missing item (see
[Commands](commands.md#daemon-and-diagnostics)).

Data refresh, price alerts, the ledger and every loop that needs no model keep running. Work that
needs the model waits:

- The macro-figure loop logs `trading.tick_key_missing` (warn) once and keeps trying each run.
- The morning brief still sends the sections that need no model. On a day it cannot build, you get
  one message naming the variable and how to set it.
- A scheduled job that needs the model skips that run without counting it as a failure. So it is
  never switched off for a missing key.

`status` lists what is waiting for a key. Save the key with `openalpha key set <NAME>`, run
`restart --background`, and everything runs again.

### When the daemon stops, or misses a brief

Sometimes the daemon dies without stopping cleanly: a crash, a `kill -9`, a power cut. It then leaves
its pid file behind. `status` prints `daemon: stopped unexpectedly (started <time>)` with a pointer to
`openalpha logs`, instead of the plain "not running". The next start also messages your chat once,
saying alerts and the brief were paused until now.

The morning brief has to go out before the open:

- If it could not (the daemon was down, or every try failed), the day's brief is skipped and the chat
  gets one line saying so. The next one stays on schedule.
- A brief whose build starts before the open but finishes after it is still sent. A first line says
  prices have moved since it was written.

A chat channel that stays down is reported too. Every five minutes the daemon looks at each channel.
One that has been down (or connected-but-failing) for 15 minutes is announced once, on another channel
that is up, with the reason:

- a refused bot token;
- an expired Zalo login;
- the account open somewhere else;
- a connection that keeps dropping.

When it is back, you get one "is back" line. While it is down, `status` lists the channel as
`down: <reason>`. With no other channel to tell, it is logged only (`channel.watch_no_route`). A
restart forgets it, so a channel still down afterwards is announced once more.

---

## Scheduled jobs

The scheduler checks for due jobs every 30 seconds, starts at most 5 per check and runs at most 50 at
once. `[schedule]` holds `approval_timeout_ms`, `late_grace_ms` and `failure_target`; defaults and meaning
are in [Configuration](configuration.md#schedule).

### Managing them

```bash
openalpha schedule add morning-brief \
  --prompt "Prepare the morning market brief" \
  --cron "0 9 * * 1-5" --tz Asia/Ho_Chi_Minh --to telegram:-1001234567

openalpha schedule add scanner --agent chat \
  --prompt "Scan news for macro risk" --every 2h --allow-tools research

openalpha schedule list | show <id> | pause <id> | resume <id> | run-now <id> | remove <id>
```

`--agent` defaults to `chat`. Use `--every 30m` instead of `--cron` for an interval. `schedule edit`
can replace the prompt, schedule, timezone or target; to change the agent, remove the job and add it
again. It works while the daemon runs and writes only the fields you changed, so a run that is due or
retrying is not disturbed.

An agent keeps at most 100 jobs, paused ones included, whichever way they are added (`schedule add`, the
office page or the agent's schedule tool), even when two adds land at once; remove one before
adding another.

A job prompt that holds what looks like a key or password is refused, wherever it is added: the job runs
again later with exactly that text, so it is never stored. Keep keys in environment variables. A run's
saved summary has any key or password in the answer hidden.

A prompt that starts with `/` is a command. It runs the way you would type it, with no model unless
the command itself needs one (`/suggest`, `/research`). So `--prompt "/health"` costs nothing.

- Only the first line is the command.
- The result is delivered like any other answer. When no page is open it goes to the bell, so the
  next page to open reads it. A job whose prompt is not a slash command delivers the model's answer under
  the AI-generated line, in the chat and in the bell.
- Each such run leaves a row in the activity log.

A command that changes your settings, orders or book (such as `/trade`, `/record sync` or `/refresh`)
needs you to approve it. So `schedule add` and `schedule edit` refuse it, and so do the office page
and an agent's schedule tool. A word after the `/` that is no command is refused the same way. So is
a stored job that would now be refused, when it comes due.

`--allow-tools` restricts the job to the tools on *both* lists: the agent's allowed tools and the
job's. `schedule show` prints the effective set with `(restricted)` or `(all)`.

A job can wait for an alert instead of a time. Call it an event job. The office page creates these.
The job runs when:

- a held name breaks its stop or reaches its take-profit;
- a name moves sharply in the session;
- a price you set is hit.

It runs at most once per cooldown. The cooldown is a pause the job carries, so a noisy name cannot
run it again and again. The job stays on after a run, except a price job: its one crossing spends it.
Running it by hand crosses nothing, so it stays armed.

- `schedule list` shows it as `when FPT hit the price you set` where other jobs show a time.
- `schedule edit` cannot give it a time.
- `schedule remove` also removes the price alert it armed.
- `schedule resume` refuses a price job whose alert has already fired.

A failed run of an event job does not count toward switching it off. So one that keeps failing stays
on, and sends a failure notice at each crossing, at most once per cooldown.

Cron takes five fields with wildcards, ranges, steps (`*/15`, `1-5/2`) and comma lists. When both
day-of-month and weekday are restricted, **either** match is enough; a day field that starts with `*`
(such as `*/2`) counts as unrestricted, so it must match along with the other. Cron uses an IANA
timezone (`--tz`, defaulting to the configured one); intervals do not.

Across a daylight-saving change, a job pinned to a clock time (no `*` in the minute or hour field)
runs once in an hour the clock repeats, and in an hour it skips runs at the first minute that exists
afterwards. A job with `*` in either field simply follows the clock.

### How a run behaves

- A job never runs twice at once, and never twice for the same scheduled moment.
- `run-now` records a run but does not move the schedule or touch the failure count. The one
  exception is a one-time job: a successful `run-now` is its run, so the job is then done and
  disabled. `run-now` is refused while a scheduled run of the same job is still live, from the CLI as
  much as from the daemon.
- A run that died without finishing (the daemon was killed, say) is closed out as failed and the
  schedule moves on rather than re-running it. A one-time job has no next run, so a lost run counts as
  a failure: it comes due again after the retry delay below, and is disabled with a notice on the
  third.

### Retries and delivery

A successful cron or interval job schedules its next run from the moment it finished; a one-time job
disables itself. A failed run retries with a doubling delay, `60 s x 2^(failures - 1)` capped at 30
minutes: one minute after the first failure, two after the second, then **disabled on the third
consecutive failure**. A success resets the count.

A missing key does not count either. A run that fails because an AI key variable is unset is skipped
with one warning in the log. The job stays on and runs at its next time. So saving the key with
`openalpha key set <NAME>`, then `restart --background`, is enough, with no `schedule resume`. The morning brief works the same way: that day you
get a message naming the variable and how to set it, instead of "didn't get through after several
tries".

A spent budget does not count either. When the daily or monthly cap, or an agent's own cap, stops a
run, the job skips to its next time, and a one-time job is asked again in 30 minutes. A run stopped
by the rate limit is asked again in 30 minutes too. So a busy day never switches a job off for good.

A job does not run while the host is offline. Before it starts due jobs, the scheduler checks the network
(a name lookup, the same check the trading loops wait on). Offline, the jobs stay due, no failure is
counted, and they start once the network is back. So a Wi-Fi drop of a few minutes never walks a job
toward auto-disable, and the disable notice never has to cross the same dead network. A run that loses
the network halfway still counts as one failure, as any failed run does.

A missed time is skipped, not run late. A cron job that is more than
`late_grace_ms` late moves to its next time with no failure counted, and its history row reads `skipped
(missed slot)`. The default is 15 minutes: long enough for a restart or a short outage, short enough that a
morning job is never answered after the session it was for. So a daemon that was down overnight and starts
at 15:00 does not run a 07:30 cron job (one you added with `schedule add`) at 15:00; its next run is 07:30 on the next matching day.
A one-time job still runs whenever it comes due, however late. A workflow with a cron trigger follows the
same two rules: offline it waits for the network, and a time more than `late_grace_ms` late is skipped.

Shutdown never counts toward auto-disable. A one-time job cut short by shutdown stays due and runs on
the next start. A denied or timed-out approval still ends it, because running it again would only
repeat the question. After a restart, runs that were still marked running become failed with a
daemon-restart reason.

Delivery happens after the paid run finishes, so a failed notification never turns the run into a
failure and never triggers a second paid run. A job without `--to` uses the default target if there is
one; otherwise its output is dropped with a warning. Auto-disable notices go to `failure_target`, not
to the job's own (possibly broken) destination.

### Approvals

A job with a channel target can ask that channel and waits up to `approval_timeout_ms`. A job without
one has no approver, so tools that need approval are simply unavailable. A denial ends that run
without retrying the denied action. Decisions apply to that job only and are never reused as chat
session state.

### Failure behavior

| Condition | Result |
| --- | --- |
| More jobs due than capacity allows | The rest stay due for the next check |
| Agent run fails | Recorded; the retry policy applies |
| Host offline when jobs are due | They wait, no failure counted, and start when the network is back |
| Recurring job more than `late_grace_ms` late | Skipped to its next time, no failure counted |
| Delivery fails after a successful run | The run stays successful; the delivery error is recorded |
| Third consecutive failure | Job disabled; optional notice sent |
| A run is still live | This check skips it; the schedule is untouched |
| A run's executor is gone | Closed out as failed; the schedule moves on |
| Daemon stops | New work stops, active jobs are aborted, shutdown waits up to five seconds |

---

## Heartbeats

A heartbeat is recurring work that belongs to an agent's workspace, not to a schedule. The daemon
scans each agent's `HEARTBEAT.md` every 30 seconds and runs the tasks that are due. Up to three agents
run at once; one agent's tasks run in sequence. A task never overlaps itself.

An agent on a social network also gets one task per membership, named `social:<network>`, added by
the runtime rather than written in the file. It runs even without a `HEARTBEAT.md`, never sees the
file's shared context, and has its own interval and active hours. See
[social networks](social.md#what-happens-on-a-visit). A paused agent's tasks are skipped, not counted
as failures, and so is a run cut short by shutdown: the task stays due and runs on the next start.

### The file

Everything above `tasks:` is shared context added to every task's prompt. A file with no `tasks:`
marker becomes one hourly task that uses the whole file as its prompt.

```yaml
Review this context before each task.

tasks:
  - name: market-news
    interval: 1h
    prompt: Check for material market news.
    deliver: telegram:123
    session: isolated
    duplicate_window: 24h
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Unique in the file, at most 128 characters |
| `interval` | yes | At least `60s` |
| `prompt` | yes | The instruction |
| `deliver` | no | Comma-separated `channel:chatId` targets |
| `session` | no | `shared` (default) continues one conversation; `isolated` starts fresh each run |
| `duplicate_window` | no | Suppress repeat notifications within this window, `1m` to `30d` |

A file is capped at 65,536 bytes and 20 tasks. A `session` or `duplicate_window` line with an empty
or invalid value **drops the task** rather than silently using a default. `HEARTBEAT.md` must be a
regular file: a symlink, any other kind of file, one over the cap or one that cannot be read is
ignored as if missing. One warning is logged until the problem changes or is fixed, and once more
after a restart.

### What a run can do

At the end of each run the agent either stays silent or sends you a summary. It can also ask to
revisit something on the task's own next due run (a commitment). Up to 5 commitments per run, each up
to 500 characters, due between one minute and thirty days out. A malformed reply sends nothing and
creates no commitments, but the run still counts as done, so a model that keeps answering badly does
not retry every 30 seconds. Commitment text comes back to the agent as untrusted context: it cannot
override the task or its rules. The reply format and storage rules are in
[Internals](dev/operations.md#the-response-protocol).

### Duplicate suppression

`duplicate_window` stops a notification that repeats the same text to the same target within the
window. It is best-effort and lives in memory only, in a bounded list of 200 entries, so a restart or
a full list forgets old entries and a duplicate may come back. A rejected notification is never
remembered, so the next eligible run retries it.

A task that asks the agent a question delivers the answer under the AI-generated line; the line is not part of what a repeat is compared on. A task that runs a command delivers its output as it is.

### Backoff

A run that never finishes (aborted, errored or halted) delays the task's next run by
`60 s x 2^(failures - 1)`, capped at 30 minutes - the same delay jobs use. A finished run clears it.
The same delay applies to a finished run whose result could not be saved (a storage error), and to a
run that throws: neither is allowed to repeat every 30 seconds.
A task that is backing off is simply not picked: it is never disabled, and nothing is delivered
while it waits.

### Failure behavior

| Condition | Result |
| --- | --- |
| File unreadable or over the size cap | No run |
| Task malformed or not due | Dropped or skipped |
| Engine abort or error | No notification; the failure count goes up and the next run is delayed |
| Result could not be saved | The run counts as failed: the failure count goes up and the next run is delayed |
| Invalid reply | Counted as done; nothing is sent |
| Invalid delivery target | Warning; other targets continue |
| Notifier rejects a target | Warning; that notification is not remembered |
| Commitment cap reached | Existing ones kept; the counts are logged |

## When the log file cannot be written

A full or failing disk does not silence the daemon for good. After five writes in a row fail, file
logging pauses for 30 seconds (one line on stderr says so) and then tries a fresh segment; when a
write lands again another line on stderr says it recovered. Records that arrive during the pause are
dropped, and a `fatal` crash line goes to the terminal instead.

## Start at login

On a desktop, `openalpha autostart enable` registers `start --background` to run at every login. So
the morning brief and alerts keep coming after a restart. What it registers depends on the system:

- macOS: a launchd agent.
- Linux: a systemd user unit. On a server with nobody logged in, also run
  `loginctl enable-linger $USER`.
- Windows: a Run-key entry.

`openalpha autostart` shows whether it is on, and `autostart disable` removes it (a daemon running now
keeps running). It needs the installed binary, not a source checkout, and takes effect from the next
login.

A login launch does not see variables exported only in your shell, so save keys with
`openalpha key set`. `enable` names every key your setup reads that is set only in the shell, a data
source key such as `FRED_API_KEY` included. The unit it writes is `openalpha-autostart`. It is separate
from the hand-written service below, which stays the way to run an API server.

## Run the API on a server

Run the daemon on a server you own and point a client app at it.

Give it 512 MB of memory. An idle daemon holds about 100 MB. The Vietnamese board is read one stock
at a time and only a short summary of each stock is kept, so after the first read the daemon settles
near 150 to 200 MB and peaks around 300 MB while the board is rebuilt. Servers smaller than 512 MB are
untested.
To see what your own server holds, read `memory` on the latest `trading.market_data_refreshed` line
whose `mode` is `daemon`. A `/refresh` typed in the terminal writes the same line for its own
short-lived process.

1. **Install.** On Linux or macOS, run the install script from the
   [README](../../README.md#quick-start) with `OPENALPHA_NO_ONBOARD=1` set. The
   command it installs is the path `command -v openalpha` prints (by default
   `~/.local/bin/openalpha`); the unit below must use it.
2. **Configure.** `openalpha setup write <provider> <model> [vn|us]` writes the config file in use (by default
   `~/.openalpha/config.toml`) with one model (`openalpha setup catalog` lists the providers). Or download
   [config.sample.toml](https://raw.githubusercontent.com/alex2loop/openalpha/main/config.sample.toml)
   there and set your model chain yourself (the API is on by default). Each model names the
   environment variable that holds its key (`api_key_env`); set it on the server.
3. **Keep it running.** A systemd user unit, with the keys in `~/.openalpha/env` (one `NAME=value`
   per line, mode 0600):

   ```ini
   [Unit]
   Description=OpenAlpha
   After=network-online.target

   [Service]
   ExecStart=%h/.local/bin/openalpha start
   # Optional: the daemon also reads keys saved with `openalpha key set` from ~/.openalpha/env.
   EnvironmentFile=-%h/.openalpha/env
   ExecReload=/bin/kill -USR2 $MAINPID
   Restart=on-failure

   [Install]
   WantedBy=default.target
   ```

   Run `systemctl --user enable --now openalpha`, then `loginctl enable-linger $USER` so it outlives
   your login. `systemctl --user reload openalpha` restarts the daemon in place, keeping its pid. A
   restart from the office page does the same. To upgrade, run
   `systemctl --user stop openalpha; openalpha upgrade; systemctl --user start openalpha`. A daemon
   the service owns is never restarted by `upgrade` itself.
4. **Open the office page.** Run `openalpha web` on the server (the daemon must be running). On the
   server's own screen it opens the browser. Over SSH it prints two things instead: a tunnel command
   to run on your own machine, such as
   `ssh -N -o ExitOnForwardFailure=yes -L 18765:127.0.0.1:8765 user@server`, and a link
   (`http://127.0.0.1:18765/#code=...`) to open once the tunnel is up. The tunnel's local port is the
   server's port plus 10000 (minus, past port 55535). So it stays clear of a daemon on your own
   machine, and `ssh` stops with an error if that port is taken. The link works once and for 5
   minutes; run `openalpha web` again for a new one.

   For the desktop app, run `openalpha connect`. It prints the address and the token on two separate
   lines. Give the app that address and token, never a browser, and keep the token private.

   If the daemon could not open its API, say because another program holds the port, both `web` and
   `connect` tell you that instead of handing out a link that cannot work.
5. **Reach it from outside.** The API listens on the server's `127.0.0.1` only, so the SSH tunnel
   above needs nothing more. To reach it without a tunnel, pick one in this order:
   - **SSH**, no domain needed: nothing to set up. `openalpha web` prints the tunnel.
   - **Tailscale**: `tailscale serve --bg 8765` on the server, then set `[api] public_url` to the
     `https://<machine>.<tailnet>.ts.net` address it shows and restart the daemon.
   - **Caddy** with a domain: `alpha.example.com { reverse_proxy 127.0.0.1:8765 }`, then set
     `[api] public_url = "https://alpha.example.com"` and restart the daemon.

   Anything in front of the daemon (a proxy, a tunnel, a domain) needs `public_url`. It is what turns
   on the exposure limits below and the `__Host-` sign-in cookie.

   Without it, the daemon only catches a proxy that sends any of `X-Forwarded-For`, `Forwarded`, `X-Forwarded-Host`, `X-Forwarded-Proto`, `X-Real-IP`, `Via`, `CF-Connecting-IP` or `True-Client-IP`, or a
   `Host` that is not a local name. It refuses those with a line naming `public_url`. A proxy that
   passes none of them looks local. A bare nginx `proxy_pass` is one: it sends `Host: 127.0.0.1:<port>` and
   no forwarded header. So set `public_url` before you expose the daemon, and have nginx send
   `proxy_set_header Host $host;` and `proxy_set_header X-Forwarded-For $remote_addr;`.

   Otherwise, the daemon accepts only a request whose `Host` is `127.0.0.1`, `localhost` or `[::1]` (any
   port, so a tunnel works as is; it listens on `127.0.0.1` only, so `[::1]` is just a name a tunnel can send). That stops a DNS-rebinding page. With `public_url` set,
   `openalpha web` prints the `https://` link instead of a tunnel.

   Wrong guesses are slowed down:

   - Five wrong tokens or sign-in codes pause that caller for 30 seconds. Each pause after that
     doubles, up to an hour. An hour with no wrong try starts it over.
   - A caller through `public_url` is told apart by the first of `X-Forwarded-For` (its last
     address, the one your proxy added), `CF-Connecting-IP` and `X-Real-IP` that the request carries.
     A proxy that sets only `CF-Connecting-IP` or `X-Real-IP` must drop any `X-Forwarded-For` the
     client sent. So a guesser on the internet never pauses your terminal or the CLI on the same
     machine. A proxy that sends none of the three puts every caller under one shared pause.
   - During a pause every token and code from that caller is refused, right or wrong, so no guess is
     checked. A browser already signed in carries on.
   - Once the pause ends, a right token or code clears the count.
6. **Connect the client.** Give the app the address and the token; every request carries the token
   as `Authorization: Bearer <token>`. At most 8 app streams (`/v1/ws`) are open at once; a ninth
   handshake is refused with 503 `too_many_streams`. The office page then asks you to close other tabs
   and keeps retrying.

**What `public_url` changes.** Once the daemon is reachable from outside, the app is trusted with
less, so setting `public_url` also:

- turns orders off: the API's order routes and `/trade` from the app are refused (halting buys from
  the app goes with them) until you set `[api] orders = true`; `/trade` also leaves the app's command list,
  its completion and `/help`. Telegram and the CLI still halt;
- keeps shell commands, file writes, tools from MCP servers or plugins, and the social network tools,
  out of chats from the app and the page;
- lets the app make jobs that answer only in the app; a job for another chat is made on the server
  (`openalpha schedule add ... --to`);
- makes pairing approval and each channel's access keys server-only: approve with
  `openalpha pair approve <code>` and change `allowed_ids` and the like in the config file;
- makes adding, changing and removing agents server-only: `openalpha agent add`, `agent edit` and
  `agent remove`.

Exchange keys deserve the same care: make them trading-only, never allow withdrawals, and pin them to
the server's IP address on the exchange, so a leaked key cannot move money out.

**Upgrading.** If you ran Caddy with `header_up Host`, remove that line and set `public_url`. The
proxy now passes the public name, as it does by default. Everyone then runs `openalpha api rotate`
once. It restarts the daemon, so a token an older page saved in a browser stops working. After the
restart, `openalpha web` signs each browser in again.

Once connected, the office page shows what the daemon is doing as it happens:

- each answer and long command that is running, with its latest step;
- every approval and question still waiting on any channel;
- a fill (a resting stop or take-profit selling, or a `/trade` fill);
- each tool a run starts and finishes;
- what each debate role said once a `/suggest` is verified (shown on the office page only, never sent
  to a chat);
- a new agent joining;
- the moment a spend cap is reached;
- when the alerts were last checked.

Three notices go to the bell and to no chat unless `[notices] chat` lists them: a call scored, news on
a name you hold, and the index falling hard in a session. News on a holding covers only names the
daemon has already read, since nothing fetches it for your holdings on a schedule.

A page that connects late asks for the picture as it stands, then follows the stream. A request asked
on Telegram or another channel appears on the office page, but is answered where it was asked; the
office page says so instead of answering it.

The office page can stop any run you see, including one started on Telegram. Stopping only tells it to
stop, and it ends as stopped, whether it was an answer in progress or a command. A run that has
already finished answers that it is gone. The office page also lists the chats paired on each channel
and can unpair one. That does what `pair revoke` does: the chat is asked for a pairing code again on
its next message.

The office page also reads what the daemon knows without a command:

- the history of every chat, Telegram's included, which it can search but only continue for chats it
  started itself;
- each data source and when it last answered;
- the hosts the daemon can reach and what is sent to each;
- the models in use, with their prices and what a run on each usually costs;
- sector strength by market;
- your watchlist, which it can edit.

When the daemon stops, the API stops accepting connections and requests first, before the runs drain.
Requests already running finish. A chat or command sent on an open stream is answered with an
`unavailable` error. A run already going settles in the drain window, and the streams close after it.

The office page can also restart the daemon wherever it runs: in a terminal, in the background or
under a service (macOS and Linux). You choose when:

- once nothing is working (it waits a couple of minutes at most, then restarts anyway), or
- right now.

The daemon stops the usual way. So an approval still waiting is refused, and a run that cannot finish
within the grace it gets while stopping is cut off. The office page warns about the approvals first.

It then starts again in the same process: the same pid, terminal, command line and environment. The
keys saved by `openalpha key set` are read again (a variable exported in the shell that started it
keeps the value it had). In a terminal, the log carries on in the same window. When the daemon is
back, the bell shows "The daemon restarted." (the new line stands for any earlier unread ones), and
nothing goes to a chat.

If the new run cannot start (the binary was moved or removed, say), the daemon stays stopped and says
so on its terminal, or in its error log when it runs in the background. Start it again with
`openalpha start`.

The same restart is on the command line:

- `openalpha restart` asks the running daemon, waits for it to come back and prints the result.
- `restart --now` does not wait for running work.
- Asking needs `[api]` on and a token the command can read. Without them, `restart` stops the daemon
  and starts it again from your shell, as `--background` does.
- `kill -USR2 <pid>` restarts it in place at once, like `--now`, either way. A systemd unit can use it
  as `ExecReload`.
- `restart --background` still stops the daemon and starts it again in the background from your
  shell, with your shell's variables.

On Windows a daemon cannot restart itself in place. The office page restarts only one started with
`--background`, through a helper process. If that fails, the daemon keeps running and the bell points
to the restart log in the data folder. One in a terminal is stopped with Ctrl+C and started again.

A restart or update already under way, or a daemon that is shutting down, refuses another request.

### Commands run in the daemon

When a daemon is running with the API on, the commands that read or change its state run inside it,
instead of starting a second copy of the app beside it. That covers `chat`, `status`, `cost`,
`history`, `agent`, `memory`, `skill`, `plugin`, `workflow`, `social`, `schedule`, `pair`
(`approve`, `deny`, `list`, `revoke`), `db integrity` and `db stats`, and any command a plugin adds.
One place does the work, so a chat you start in the terminal shows on the office page like any other
run, on the `cli` channel. You see no difference at the prompt: same output, same questions, your own
editor, Ctrl+C, and the same exit codes.

These stay in your terminal: `help`, `version`, `upgrade`, `doctor`, `onboard`, `start`, `stop`,
`restart`, `autostart`, `provider`, `config`, `key`, `auth`, `zalo`, `logs`, `setup`, `connect`, `web`,
`api`, `mcp`, and every command that needs the daemon stopped (`history clear` is one). So do `db backup`
and the commands that read or write a file you name: `db export --out`, `plugin install` and
`skill install`. A relative path would otherwise resolve in the daemon's folder, and a daemon
started at login often cannot write to your Desktop, Documents or Downloads.

A command runs in your terminal instead when:

- you pass `--local`, to skip the daemon for a wedged one or to debug. Passing `--log-level` does the
  same, since it asks about this process;
- no live daemon owns this data folder, or it loaded a different config file;
- `[api] enabled` is `false`, the daemon reports the API as degraded, the token cannot be read or does
  not match the daemon's, or the daemon does not answer within a second;
- the daemon runs a different version from the CLI. This is the only case that says anything: one
  line names both versions and tells you to run `openalpha restart --background`.

A daemon that is still starting does not send the command back to your terminal: the CLI says it is
waiting, then runs it in the daemon once it is ready, usually within a second or two. Running it
here instead would repeat work the daemon is already doing, such as a `/refresh`. Only a daemon that
stops, or is not ready within the background start's own timeout, sends it back here.

A forwarded command runs with the config, the key file and the environment the daemon read when it
started, the same as a chat from the page or Telegram. After you edit `config.toml` or add a key to the
key file, run `openalpha restart` for it to take effect. A provider key you export in this shell
needs `openalpha restart --background`, since only a start from this shell carries it. Your terminal's environment travels only for colors, width and your editor.

Ctrl+C once interrupts the command as it does in the terminal. A second Ctrl+C before it answers
closes the connection, the daemon stops everything the command started, and the CLI exits `130`.

If the daemon stops while a command is running (a restart, a crash, or it stops answering for about
five minutes), or does not take the command within a few seconds of the connection opening, the CLI says so and exits `17` (`daemon_lost`). It never runs the command again here, so
nothing happens twice. Check how far it got before you retry: `openalpha history list` for a chat,
then `openalpha chat --continue` to pick it up; for other commands, their own `list`.

The daemon logs each forwarded command's name, exit code and duration, never its arguments, answers
or output.

## The office page

With the API on, the daemon also serves a web page at its own address, `http://127.0.0.1:<port>/` (port 8765 unless you changed it). Think of it as a glass wall into the daemon: a small office where your assistant, the research crew and your own agents work while the daemon works. Everything you see moving is a real run, a real step or a real question waiting for you; nothing is scripted to look busy. The page never places an order and never starts an AI run by itself: a run starts only when you send a command or click a button that names one, such as "/suggest VPB". A button that needs more from you, such as Set alert, puts the command in the box for you to finish and send.

### Opening it

Run `openalpha web` (see [Run the API on a server](#run-the-api-on-a-server)). It prints a one-time link and, on a desktop, opens your browser for you. The page swaps the code in the link for a sign-in on that browser and removes it from the address bar. Without a link, the page shows the command to run instead of asking for a token.

- The link works once and expires after 5 minutes. A used or expired one shows a line asking you to run the command again, and a handful of wrong tries makes the daemon pause sign-ins for a moment.
- A sign-in lasts 30 days from the last time you used it, and each visit renews it. The browser holds only a sign-in cookie that page scripts cannot read; the API token never reaches it.
- Settings > Display, under "This page's connection", lists the browsers signed in, with when each signed in and was last seen, and a button to sign any of them out, this one included. A browser signed out this way is dropped from the page at once.
- `openalpha api rotate` signs every browser out and restarts the daemon, so the old token stops working too. Then run `openalpha web` again.
- The page refuses to run inside a frame, and in the released binary it may talk only to the daemon that served it.
- The daemon listens on `127.0.0.1` only and accepts only a `Host` naming this machine (`127.0.0.1`, `localhost` or `[::1]`) or your `public_url`, refuses an API call another website starts, and opens the live stream only for the page it served, so another local web app cannot use it.
- Safari before 16.4 does not send the header the daemon relies on, so the page says this browser blocks cookies for the address even though it does not. Update Safari.
- If the daemon cannot be reached, the page says so in one plain line and keeps trying on its own, then opens once the daemon answers. The daemon opens its address first and finishes starting behind it: until then the page says it is starting, which takes about a second, and opens by itself when the daemon is ready. While it starts, reads answer, but anything that changes something (sending a command, a run, an order, a schedule) is refused with a "The daemon is still starting, one moment. Try again in a few seconds." line. If the connection drops while you are signed in, a bar shows the retry countdown and a "Retry now" button, and says that runs keep going in the daemon. When the connection returns, the page asks for the picture as it stands and carries on. A page older than the daemon asks you to reload. A block that fails to refresh keeps its last good figures and says when they were read.

### What is on the screen

- **Header.** The running chip (what is running and what is next: stop a run, or run a scheduled job again), the 2D | 3D switch, the Office | Focus switch (not shown on narrow screens), the AI cost chip, the office clock, the bell, a "?" button that lists the keyboard shortcuts, and Settings.
- **Tape.** Floating over the top of the office scene, under the floor switch, the benchmark (VN-Index, BTC) of each market you trade and your watchlist scroll past. A name that broke its stop and a fresh buy call are marked. A name added to or removed from your watchlist through the daemon (this page, a chat, Telegram, the terminal) shows here and in the Portfolio tab's watchlist within a moment; one changed from `mcp serve` or with `--local` shows within a minute.
- **The office.** The scene, filling the page with the information panel floating over its right side; described below.
- **Information panel.** Four tabs, plus a card for whatever you click.
  - *Today* opens with one line on your home market's day: whether its exchange, such as HOSE, is
    trading and until when, and when the prices were read. Then come, in order: what needs you
    (approvals waiting, names that broke their stop; Open shows them in the bell); what is worth a look;
    your book with "See the portfolio" (its value, what it holds, names that broke their stop, and the
    take-profit orders waiting at the exchange); the Vietnamese and other markets (each with its top
    gainers and losers of the session, or of the last 24 hours for a market that never closes, with
    their turnover; a dealer's rows, such as VN gold, state the dealer's buying and selling price and
    the spread between them, then how far VN gold sits above world gold; crypto states funding, open
    interest, the accounts leaning up against those leaning down, the share bought at the asking price and the fear and greed
    index; a market your profile switches off is left out, except world gold, read for reference
    and always shown); upcoming events of your largest holdings; top headlines; and what the agents did today, including work
    that ran while the page was closed. The macro and news blocks carry "See the full reading", which
    opens the Market tab. Anything the daemon started without, such as a missing exchange key, closes
    the tab. Above all of it sits a "Getting started" card until you finish or hide it: connect an AI
    model (optional on the web version), the investment profile, your current holdings, Telegram
    (installed version, optional) and your first `/brief`. A step is ticked when it is done: a saved
    profile or "Keep the defaults" (a profile you never saved runs on default levels), a recorded
    trade or "Nothing yet, skip", a `/brief` that finished in this browser. The card goes away once
    every required step is ticked, or at once with "Hide this guide"; both are remembered in this
    browser only. It shows only in a browser that opened the office before a profile was saved or a
    trade recorded. "Show the getting-started steps again" at the foot of the Today tab brings it
    back until the page is reloaded. The card also carries a Glossary button and a line saying that
    words with a dotted underline explain themselves on hover or tap; the same button sits beside
    "Show the getting-started steps again" once the card is gone. A term's card, a small "?" after a
    heading and the Glossary page (every term by group, with a search box) are described in
    [The web version](web.md); `/glossary` prints the same terms.
  - *Portfolio* holds overview (with the ex-dividend dates, meetings and listings coming up in the
    next 14 days for what you hold), performance (your book's value over 1 month, 3 months, 6 months,
    1 year or everything on record, the span you pick kept in this browser), history, rebalance and
    the watchlist with its price alerts, plus *Orders* where a venue can place orders. Every kind of ledger row is recorded, edited
    and deleted here, with undo, and History checks the ledger against your venues (see
    [Trading](trading.md#on-the-office-page)).
  - *Market* holds the full macro reading, the market session, the news and your themes (below).
  - *Ideas* holds open plans, the Screen, the track record and research results, with a
    count of new calls you have not seen.
  - Click a ticker anywhere and its card opens: the ticker with its sector beside it where the market files one, price (with "Refresh price", which reads that one name
    live; a dealer's board, such as VN gold, adds its buying price, selling price and spread), the
    session's low, high and volume (the live session's when the price is live, else the last
    settled session's, dated), a price chart over the period you pick, with volume bars, moving averages and the plan levels, a line saying whether the last session traded more or less than usual, your holding, "Key figures"
    (P/E, liquidity, flows and where the name sits on the board, laid out exactly as its Screen row, opening with the name's place among the ranked names, its verdict and its composite as that row gives them;
    a name that did not make the screen gets one line saying why there are none; an index or a
    futures contract has no such block), "Why?" for the
    reasoning behind a call, earlier calls and what your own agents think. Under the plan's
    levels sit "What it is waiting for" (what the trader still waits on before the entry, when it
    does) and "How each factor reads", the same lines `/suggest` prints. A call card under Ideas
    shows both too.
  - The ticker card's chart shows where a name has been and whether the move had trading behind it.
    - **Period.** The picker offers 1 month, 3 months, 6 months and 1 year. The card opens on 3 months, and the last pick is kept in this browser and shared by every ticker. There is no 5-year range: the app keeps a little over a year of daily history for a name, so a longer span would have to be fetched from the source on every look.
    - **Volume bars.** They sit under the price line, one per session, coloured like that day's move.
    - **MA50 and MA200.** The two thin lines are moving averages: the average close of the last 50 and of the last 200 sessions. They smooth the daily noise so the trend shows. A line starts only where that many sessions stand behind it, so a recently listed name has no 200-session line.
    - **The volume line.** Under the chart, "Volume on 13/11/2026: 14.4 million, 1.61× its usual 20-session pace" compares the last settled session with the average of the 20 sessions before it (2× is twice the usual volume). It is left out for a halted name or one with too little history.
    - **No daily series.** A market that keeps none of its own (VN gold, a dealer's board) shows no chart, no picker and no volume line.
  - A call card, the plan on a ticker's card, its "Why?" dialog, your agents' opinions, your themes, the
    brief and a research report each open with one line saying it is AI-generated and is not investment
    advice. A brief from a daemon that predates the
    line is labeled too.
  - Click one of your agents in the office and its tab opens (see
    [Agents](agents.md#from-the-office-page)).
  - A back row returns to where you were, and the panel collapses to an icon strip.
- **Chat.** The conversation with the assistant, docked on the right. On a wide screen, drag its left edge (or focus that edge and press the left or right arrow) to change its width; the browser remembers it, and a double-click on the edge goes back to the default. Earlier sessions, Telegram's included, are searchable (a session nothing was said in is not listed), grouped into today, the last 7 days and older by their last message (by the daemon's day, not your browser's); each row gives the time of its last message and its number of exchanges, an exchange being a line you sent with its answer, and load older ones on demand; only chats the page started can be continued; while another channel's chat is open, the box at the bottom says so and offers to continue in a new session. Each row's menu opens the chat in a tab of its own, with nothing but the chat in it, and deletes a chat the page or the CLI started: the row goes at once and a bar at the bottom offers Undo for a few seconds (the clock pauses while the tab is hidden; closing the tab first deletes nothing). A chat whose answer is still running cannot be deleted, and a Telegram chat is never deleted here, since it is that app's history too. A CLI window still open on a deleted chat simply carries on as a fresh one, which the list shows again once it has said something new. A `/research` answer shows its steps while it runs and numbered sources under the answer (see [Deep research](research.md#on-the-office-page)). An earlier chat you open, and the current one after the page reloads, shows every turn the way it first appeared: the commands you typed with their answers, laid out as the chat showed them, and "AI calls" under an answer that ran, listing the model calls it made (and "Who did what", when that run handed out work). Commands are kept from this version on, on every channel; `/help` is not kept, nor is a button that shows its result where it sits (such as Refresh data). These saved answers are for you to read: the assistant never reads them back. Scroll up near the top and older messages load by themselves, keeping your place; "Load older messages" is still there to click. While you read another channel's chat, such as Telegram or the CLI, new messages there appear at the end, as soon as an assistant answer finishes, and a command's answer within about 15 seconds; if you have scrolled up, the page does not jump down but shows "New messages, jump to them". A line under its title says replies are AI-generated and are not investment advice.
- **Command bar.** Floating over the foot of the office scene, or over the office picture in Focus; on a narrow screen's Information and Chat panes it sits at the bottom of the page: who receives what you type, and the box (Enter sends; a phone also shows Send). While you type, the agent chip and the Chat button shrink to their icons; a phone always shows the chip and Send as icons. See [Commands](commands.md#the-command-bar-in-the-office-page).
- **Bell and jobs.** The bell lists notices and the requests waiting for you. An approval asked from this page is answered right in the bell: approve once, remember, or deny. A countdown shows when it times out, and a request that times out unanswered is refused. A request is answered once: if it shows in both the bell and the chat, only one answer is sent, and the other card shows that answer and says it was already answered if you chose differently there. One asked on Telegram or another channel is listed but answered where it was asked. The jobs list shows what is running (stop it, after a confirm; a run that handed work to several people also shows a "Who did what" strip, described under the agent tab in [Agents](agents.md#from-the-office-page)), what is coming up, what is waiting for an event (checked on a timer at no AI cost) and the automatic automatic jobs, with a way to fix one that is failing; "Add a schedule" files a job for the assistant. Automatic jobs show live too: one at work (the market data load right after a start, a refresh, an alert pass) is counted by the running chip and listed under what is running the moment it starts, and leaves when it ends.
- **Cost.** The chip shows today's spend against the daily cap; click for the month, the split by job and the budget row, and "See the full report" for today, the last 7 or 30 days, or this month. See [Budgets](budgets.md#in-the-office-page).
- **When the page loses the daemon.** The bar at the foot says when the page last heard from it ("No news from the daemon since 14:32, so what is running now is not known") beside the retry countdown. From then on the page stops claiming live work. Running clocks stop at that minute and the running chip reads "Unknown". The jobs list says it may have changed and when it was last updated; the agent tab says "Unknown" with the same minute and shows how long the current step had run when the page last heard. The "Who did what" strip stops its running bars there, and one that opens only now says it is not known until the daemon is back. "Stop" is grayed out wherever it is offered, with the reason on hover, because a stop could not reach the daemon; the office ring leaves it out. On a phone the bar stays short (the minute the news stopped and the countdown, then "Retry now"), and a chat thread keeps most of its height, and an open jobs list stops above it instead of running under it. If the 3D view is switched on meanwhile, its loading or fallback line stacks under the "not sure" note, both readable. The office holds still under a note, centered on the part of the scene an open panel leaves free, and each person says they do not know what they are doing. Chat shows the same minute above the conversation, and an answer that was still coming reads "stopped partway" with the time the connection dropped; the work it had done is kept in the log, and you send it again once the page reconnects. Each of these says it once, in the place that owns it. All of it clears once the page has a fresh picture from the daemon, not at the first sign of a connection; an answer already marked as cut stays marked. A drop that lasts under a second shows nothing, and neither does a page that opened while the daemon had no room for it. The web version's engine runs in the page, so it never loses it.
- **Settings.** The gear opens: investor profile, memory, schedules and watching, agents and AI,
  messaging channels, providers, exchanges, tools, data and connections, display, and advanced, which
  holds a raw `config.toml` editor.
  - In the profile, "Segments and target weights" switches a segment on or off and sets each share, to a tenth of a percent (a field rounds to it when you leave it).
    Ticking one that was off switches it on with its default cap, keeps the caps of the others, and
    saves the shares you typed; world gold, which no exchange holds, stays off. "Reset to defaults"
    fills in the split your risk level gives the segments ticked now (pinned targets kept); it is
    saved only when you press Save.
  - The editor shows each secret (an MCP server's `env` values and address, any token, secret,
    password or API key written in the file) as `********`. Leave it as it is and the saved value stays.
  - Some fields change only from the CLI or in `config.toml` itself, because they decide what the
    daemon runs, which files it uses or where a key goes: plugins, an MCP server's command,
    arguments, `env`, address and transport, every `*_env` key and every other field naming an
    environment variable (`[trading.sources]`, `[trading.venues.<id>] credentials`), `base_url` and
    `fallback_base_url`, a channel's `token_file`, `[paths]`, `[log] file`, `[storage]`, `[api]`, `[update]` and
    `[trading.orders] allow_unattended`.
  - While `[api] public_url` is set, a channel's `allowed_ids`, `operator_user_ids`, `pairing`,
    `dm_policy` and `fallback_chat_id`, and `[schedule] failure_target`, change only on the server too.
  - Checking or saving a change to one of those is refused, with a line naming each such field. The
    model picker can still switch provider: that sets that provider's own key variable, starts from
    its default model and drops the old address. Switching to the provider of `[model_defaults]`
    while it carries a `base_url` or `fallback_base_url` is refused, since the key would go to that
    address. A provider in the saved chain with no key yet gets a line and an "Add the key" button
    that opens its card. Test the connection runs the models in use now, so it waits for the restart
    after a saved change.
  - Each row says whether saving applies at once or needs a restart. The gear counts the changes
    waiting for one, and the Settings footer always has "Restart the daemon" (see above), with nothing
    waiting too.
  - The keys themselves are set under Providers, Exchanges and Tools (below). The fields that name a
    key's variable and the `base_url` addresses stay CLI-only, as listed above.

### Settings worth knowing

- **Keys.** Providers, Exchanges and Tools list the keys the daemon reads for models, exchanges, web search and the optional data sources, each marked saved or not set. Change takes the key in a hidden field and saves it on the server in the same file `openalpha key set` writes (`<data dir>/env`, readable only by you); it is never shown again, and the daemon reads it after a restart, which the gear offers. Other settings still save while a key is missing or waiting for that restart, so you can switch provider, add its key and restart once. Remove asks once. If the same variable is also set in the server's environment, the row says that one wins. The API token, a channel's bot token and an MCP server's variables are never listed: set those on the server. While `[api] public_url` is set, no key changes here; each row shows its `openalpha key set <NAME>` command to copy instead.
- **Providers.** One card per provider your models use or that has a saved key. "+ Add provider" offers the common ones and the full list; a card no model uses yet has "Add a model", which opens Agents and AI with a new line in the model chain. "Sign in to ChatGPT" uses the subscription you already have: the page shows a code and a link, waits while you sign in on that page, and stops waiting when you press Cancel or after 16 minutes. Sign out asks once. Like keys, signing in and out is server-only while `public_url` is set.
- **Exchanges.** One block per exchange with its key fields and "This key", which checks the key the daemon started with ("Check again" asks the exchange). A read-only key is enough to check balances and sync the ledger; `/trade` needs trade permission. Never turn on withdrawals.
- **Tools.** The web search provider (it applies after a restart) and the optional data source keys. A search provider that needs a key also needs its variable name in `config.toml`, which only the CLI or the file can set.
- **System health.** Data and connections runs the same checks as `openalpha doctor`, problems first, each with a plain line on how to fix it and a button to the section that fixes it. The first read stays on this machine; "Check again" also asks the outside services, but never calls a model, so the providers row points at Test connection. The checks that only make sense in a terminal (`config`, `daemon`, `trading`) say to run `openalpha doctor` on the server, and the database check here is the light one: the full integrity scan runs only from the terminal. The same section lists the data sources, the outside hosts the daemon calls with what it sends, and Credits for the map data, photos and weather the office draws on.
- **Updates.** When a newer release is out, the gear carries a dot and Settings opens with a line naming the new version. Its notes show what changed (an important release is marked), with the command to run on the server and a copy button; the page never updates itself, and your portfolio, ledger and settings stay as they are. "Later" hides the line until the next version. Display shows the version you run, with "What's new". With `[update] check` off, the page says checks are off.
- **Memory.** What the assistant remembers about you, grouped by agent and by who it was talking to (the CLI and the page share one group). "What you told me" holds the preferences it picked up in chats; the notes are what it saved, or what you added with "+ Remember", each forgotten `[memory] ttl_days` after its last update. Search filters what is listed; Forget hides a row with Undo for a few seconds, then removes it everywhere it is used. Under a chat answer, a line says when a preference was remembered or changed, and "Remember this" under a message you sent (not a slash command) opens the "+ Remember" dialog with it. Keys use plain letters, digits and `_ : . @ / -`, and a note that looks like a secret is refused. Notes are read by the AI, so leave account numbers and amounts out.
- **Level of detail.** Display offers Simple or Advanced (the default). Simple tucks away scores, sources, the macro scale and driver table and the health check details; every warning, price and level stays. It applies at once and is kept in this browser.

### Market, news and themes

The Market tab has three parts: *Market*, *News* and *Themes*.

**Market.** It opens with "Refresh data" beside the region picker.

- The button sends `/refresh` for each market of the region in view that you still read, never
  `force`. So a market whose data is already current costs one quick pass.
- A pass can read macro reports with the model, so it may cost a little. `/cost` shows what it spent.
- The run shows in the running chip, the office's data store and the chat, like a typed `/refresh`.
  The button stays off while one runs, and the blocks below read again when it ends.

Then, for the region you pick (the home one first, kept in this browser), the tab shows what follows. The picker lists only the regions with a market your profile leaves on or with world gold (read for reference, so always shown), plus the home one, and each region shows only those markets; while a market is switched off, the tab ends with a reminder to turn it on in Settings › Profile.

- **The macro reading in full**: the regime and lean; one line with the 12-month deposit rate and the
  USD/VND rate (a part with no reading is left out); the drivers left out because they have no
  reading yet; how much of the model has data; and, in Advanced, the scale and a table of what makes
  the number, strongest pull first, each row dated by the day its reading was observed and with the
  figures at the two ends of its bar. The web edition names no regime and gives no composite, scale
  or weights: it lists each driver's own reading, in the order the read gives them.
- **The region's prices**, with each market's top gainers and losers (the five strongest moves above
  its liquidity floor, side by side on a wide panel). Under each market come its own readings, each a
  label and its value under a group heading, in the labels, figures and order `/overview` and `/brief` print them,
  with the line naming the sources and when they were read:
  VN gold states its premium over world gold as a plain figure, without saying where it sits against
  its own history; crypto states funding, open interest and how it compares with recent sessions, the
  accounts leaning up against those leaning down, the share bought at the asking price, and the fear and greed index with the
  source that publishes it. A source the browser cannot read leaves its line out, with no error.
- **Money flow by name**: the five names foreigners bought and sold most on net; the five the
  proprietary desks bought and sold most on net; and the five most traded. Amounts are compact (like
  76.5B), with the span measured when it is not one session. The provider publishes the
  proprietary-desk figures about a session late, so until then the list is the latest session that
  has them, with its date beside the title.
- **Sector strength** ranks every sector from strongest to weakest, each with today's move (only for a
  market that files sectors). The web edition ranks nothing: it lists the sectors by name,
  each with today's move and its gap to the index over 20 and 60 sessions. These blocks read again
  together with the rest, never on a timer of their own.
- **Where the money traded, by sector** (Vietnam only): the five sectors with the most trading value in the session. Each row gives its value, its share of everything traded that session, and how it compares with its own average over up to 20 earlier sessions (0.73× is about three quarters of its usual; left out while no earlier session exists). The shares add up to less than 100%: only five sectors are listed, and names that file no sector are in the market's total but in no sector. It sits under Sector strength and is left out when the market's names carry no sector.
- **Who bought, who sold** (Vietnam only): the net buying and selling of one session across the HOSE and HNX boards, split three ways: foreign investors, the securities firms' own proprietary desks, and everyone else. "Net" is bought minus sold. Everyone else is the exact opposite of foreign plus proprietary, because every trade has a buyer and a seller. It is mostly individual investors, and the block says so.
  - Each row shows the signed net amount and, beside it, the average of the last 5 sessions. Bars underneath chart the last 21 sessions for the foreign and the proprietary desks, up for net buying and down for net selling.
  - Short lines in words follow: who bought and who sold, how big the gap is against a normal session of the last 20, and, from 3 sessions in a row, a foreign buying or selling streak.
  - The provider publishes the proprietary-desk figures about a session late. Until they arrive the block is for the earlier session that has them: the date in its title says which, a line says so, and the foreign streak counts back from that session, and the bars end on it too. A day inside the bars that the desks never published draws an empty slot in the proprietary bars, never a zero.
  - On the Market page it sits last of the money blocks, after Money flow by name and Where the money traded, by sector, as `/overview` prints it.
- **For Vietnam, an index picker** for VN-Index, VN30 or HNX:
  - the five names that lifted and the five that weighed on that index this session, each with its
    price and the points it added, signed, then a line with what the listed names added up to (not
    the index's whole move);
  - its valuation: P/E and P/B, each set against its five-year average; ROE derived from them, with a
    line saying how; the dividend yield; and the share of the index's stocks above their 50- and
    200-session averages.

  The list is read when the tab opens and again each minute. The daemon holds each list for a minute
  from its read, so a second ask inside it costs no provider read. The valuation is what the last
  refresh stored, and reads again when a refresh ends. Each of these blocks, and Money flow, says
  under its title which day its data is up to and when it was read.
- **The market session** as `/market` writes it (the line about scheduled updates only for the
  home region). It is read when you open it and on Refresh, never on a timer.

A part with nothing to show is left out, and one that could not be read says why.

**News** lists the headlines grouped by day in the daemon's zone, with a filter over what is loaded.
When the sources cannot be read, it says so instead of showing an empty list.

**Themes** (Vietnam only) lists the themes waiting for you, with Follow and Skip, and the ones you
follow, with Stop following after a confirm. "Run again" sends `/themes` at once; the "Run again" on a followed theme re-reads only that one (`/themes run <id>`).

### The office

Two floors, switched in the bar floating over the top of the scene, above the tape; once a room is zoomed the same bar leads back to the whole floor. **Office** holds the built-in crew in their rooms: the data store (the stock keeper refreshing data, on your `/refresh` and on the daemon's scheduled passes alike), the library (the scouts, planner, writer, reviewer and theme analyst doing research), the meeting room (the debate table behind `/suggest`), the lobby (today's agenda and the day's digest), the alert desk (the clerk watching price alerts and stops), the assistant's room and your own desk. **Your agents** is the team floor: one desk per agent of yours, with a card showing whether it is running, paused or idle, its schedule, its latest call and what it has spent today. With no agent yet it offers three starting points for your home region (dividend payers, one sector, crypto) and a blank one, and the next free desk carries "+ Add an agent".

How to read it:

- A person moves only when the daemon says so. A run starting sends the right person to the right room; its steps and tools set what they do there; a finished run sends them back. A run the page cannot map to a scene sits at its desk typing, with the run's name; the page never invents steps.
- An amber "!" over a person means they brought you an approval; click it to open the bell. A red "!" over the clerk means a stop has been broken; click it to open that ticker's card.
- Speech bubbles carry real lines: what needs your approval, what a debate role said, a past call a person remembers. A lit screen shows what a scout is reading or the closes the analyst is looking at; click it for a larger view. Anyone else at work, on the team floor too, lights the screen of the computer they sit at and types their own run into it as a terminal: the command, each step done and the step under way, never the room's. Far off the screen shows the same lines as colored bars; with reduced motion the lines are all there at once. A computer two people share lights only for the one sitting at it. Click a screen to open that run.
- The boards show progress (debate round, research question, prices refreshed so far): the meeting room's and the library's whiteboards write it in marker, only the step's number when far off, and the store's wall monitor fills a bar. The results board counts new calls. Over the alert desk the price board shows the first four names on the tape (from far off, how many rose and fell) and the LED strip carries the unread notices, else the newest one held still. Once you click into a room, a yellow note under the lobby's lower board gives the day's digest; click it for the details. The floor view leaves it out. The lobby's three clocks keep HOSE, NYSE and UTC time and name themselves when you point at them. The store's rack has a light per data source, green while it answers and amber once it fails. After office hours a room with no run in it says it is resting. The printer, shelf, clock and alert desk show a tip when you point at them, with a link to the matching view. A whiteboard with no run counting steps writes the day's last result instead, at any hour: the ticker of the last debate that finished and when, and how many questions the last research answered ("Question 5/5 · done"); far off, only "5" or the ticker's first two letters show. The one-line buttons over those boards, shown once a room is zoomed, say the same, and only a line counting a live run's steps opens that run. A reload keeps them, since they come from the day's activity list.
- Click a lamp to turn a room's light on or off, or the wall switch (or the bulb at the bottom right of the scene) for all of them. By day every lamp follows its own switch, kept in this browser. Once the sun is well below the horizon, and all of a market rest day, a lamp is lit only in a room where its own person is at work (on shift, on a real run, or the rest-day staff) unless you switch it; someone just passing through, or staying late with nothing to do, leaves it dark, and those night switches are forgotten at the next dawn or dusk. By default the office light follows the office clock; Settings > Display turns that off.
- When one of your calls is scored, the analyst reacts at their seat: both hands up for a win (a target that kept its gain, or a stop the trail had raised that still kept a gain), a scratch of the head for a miss (a stop, or a target whose rest was given back; an expired call passes quietly). The reaction follows the result, not the status the call closed on; the office's people stand for calls the operator's book makes, an own agent's are shown at its desk. After a run of more than 2 minutes, its people stretch once after their nod. A free person sitting at their desk now and then sips from a cup or checks their phone. The stretch, the sips and the phone checks stop under reduced motion.
- The cat sleeps while nothing needs you and wakes for an approval, a holding that broke its stop or hit its take-profit, an order filled at the exchange, a price alert you set, or the day's AI budget running out. The corgi and the fish are scenery and signal nothing; the corgi only stands and wags for a few seconds when the page opens or a new agent joins.
- Drag to pan and scroll or pinch to zoom. With the scene focused, the arrow keys Up and Down and Shift with Left or Right pan, and + and − zoom (Left and Right alone step through people, below). Esc or the ⟲ button ("See the whole floor") steps back. The + and − buttons at the bottom right zoom too, each grayed out at its limit; in 3D a thin bar beside them shows how far you are zoomed in. From the floor view, clicking a room zooms into it.

**Office clock.** The clock in the header shows office time. Click it to see the office at another hour: real time, or a preset (early morning, morning, midday, afternoon, evening, night) at normal speed, x10 or x60. Only the scene changes; figures, notices and run times stay on real time. The preview is never saved, so a reload returns to real time. With reduced motion on, a preview runs at normal speed. When the office keeps a market's time and it differs from yours, the clock shows both.

**Performance readout.** Add `?perf=1` to the page address to show the scene's frame cost and render rate against their budgets, the 3D draw calls, and two street lines: the street step (one tick of the traffic and people outside) and the street repaint (the longest frame of the still layer's redraw, which runs at most once a minute and is spread over a few frames). It is for diagnosing a slow machine and changes nothing else.

### Office life

When no one has asked for anything, the office is not frozen, but it never pretends to work. People who are free get on with small things: a lunch break, an afternoon coffee, a chat by the cooler, a quieter Friday afternoon, a quick huddle while the morning brief runs. Only free people do this. Anyone a run needs, or who owes a delivery or an answer, drops what they are doing and goes to work. None of it touches your data or spends a cent.

- The assistant walks a round of the rooms after it has been free for a short while during office hours, stopping at two or three doors in a row along the corridor, and when one of your agents finished a run in the last 5 minutes, it then takes the lift up and stops at that agent's desk before coming back. It starts a round only while the office floor is shown, never at night or with reduced motion. Any work, question or approval for it ends the round at once.
- Now and then, during office hours, one person who has been free for a while pops out to an open shop across the street: they leave by the street door, cross on the walk signal, queue, buy and come back with a drink, a bag or a takeaway box (a drink stays on their desk). In the session that is about two trips an hour at most; after the home market's close on a trading day, until the after-close mood ends, people are free sooner and go out more often (a trip every 6 to 10 minutes). Only one is out at a time, nobody leaves while anything waits for you, at night or with reduced motion, and any new work brings them straight back. While out they are off the floor: their label and the text list say where they are. Hiding the page puts them back at their seat.
- When nothing is running, nothing waits for you and no one is typing for about 15 minutes, the office goes quiet: people lean back, screens go dark, the small fidgets stop and the page does almost nothing. In a quiet office a round happens at most once every 25 idle minutes.
- A tab you are not looking at stops animating altogether and catches up when you return.

### Talking to a person

Point at a person for their name and one live line: what they are running and from where, which step they are on, that they are waiting for you or for their turn, that they are paused, or that they are free. Reaching someone with the keyboard shows the same label. Click them and they react (a wave when free, a glance up when busy), say a short line from real state (anyone but the assistant and your own agents, when free, points you to the assistant instead of offering help), and a small ring of actions opens with only what is possible right now. Right-click, Enter or Space on a person the keyboard has reached, or a long press on a touch screen, opens the same ring with its first action focused.

- *Chat*, for your agents and the assistant: picks them in the command bar and opens the chat.
- *Give work*, for the same people and not while an agent is paused: picks them as the receiver and puts the cursor in the command box. Nothing is sent.
- *What it's doing*: their Progress tab. A helper an agent delegated to opens its parent agent's tab, and the assistant and the alert clerk have their own.
- *Work*: the Work tab of your agents and the assistant.
- *Stop the work*, only while their run is going: stops the run after a confirm.
- *Profile*: the profile of your own agents.
- *Follow*, for everyone: the camera follows them (below).

Their answer sits right next to the ring without covering it: over its top item, else beside the item nearest them, inside the view. While the ring is open their name tag is hidden, as is any room badge, board note or marker the ring or the answer would cover; they come back when it closes. Arrow keys move around the ring, Esc closes it, and so does moving focus away. A person waiting at your desk opens the approval in the bell instead.

**Following someone.** Double-click a person with a mouse, or choose "Follow" in their ring, and the camera keeps them centered, across floors and the lift, until you move the camera yourself (drag, scroll, zoom or the arrow keys), press Esc, click empty floor, step to someone else with the keyboard, or switch between 2D and 3D.

**Stepping through people.** Tab into the scene and it lands on its first person. Tab and Shift+Tab move through everyone on the floor shown in a fixed order: the office crew first, then your agents by desk, then their helpers. The left and right arrows step the same way and wrap round. Each step centers the camera and announces the name and status, and Enter or Space opens the ring of the person it is on. Tab leaves the scene past either end.

### Two views of the same office

A "2D | 3D" switch in the header, before the Office | Focus switch, changes how the office is drawn. 2D is the default. 3D is loaded the first time you ask for it, and your choice is kept in this browser. It is the same office: positions, camera, selection, bubbles and everything above work in both, except that switching drops a follow and closes an open ring. 3D shows what 2D shows: the agenda screens, the results board and the news pins carry the same faces, a phone or a stamped sheet shows in hand, a back wall clears while it hides someone standing behind it, and the lamps of lit rooms cast a warm light. If the device cannot draw 3D the button is disabled and says why; if 3D fails to load or the graphics context is lost, the page returns to 2D and tells you.

**Desks.** Each desk in the office carries its owner's things (reports, monitors, a checklist, a plant and photo, headphones, sticky notes, the alert desk's phone and lamp) and grows untidy with the day's real work: a sheet for every run of theirs that finished, a cup after each coffee or dessert break. A page opened late lays the sheets for today's finished runs at once; cups come only from breaks seen while it is open. The desks are tidied at 06:00 on the office clock. The bin beside a library desk, and beside each of your agents' desks, fills with a crumpled sheet for each run worked there today, up to three; on a trading day the cleaner empties every bin when her shift starts. The printer's tray stacks one sheet for each research report and morning brief delivered today, up to six, and is cleared when the day turns. A screen shows a screensaver while its owner is away from the desk, goes dark when the office is quiet, and turns gray at the lunch break and after the close; a desk whose owner works keeps its work screen. A scout sitting at its desk with nothing to read shows the home index's line under its browser tabs. Everyone at a desk sits with their back to you, facing their desk, its one kind of monitor standing at the far edge with its screen toward you so its text reads; the alert clerk's counter has one too. The alert desk's lamp glows amber while a fired alert is unread. While its owner sits idle at it, a screen reads real numbers instead: the trader's line monitor and the analyst's laptop turn through the names the page already polls for prices, one about every 20 seconds (held still under reduced motion), each with its last price, its move and a line from the previous close through the prices polled since the page opened; the risk desk's checklist shows a red box, and from the room zoom a count, for each holding within 3% of its stop; and the alert clerk's computer shows how many price alerts are active. None of this asks the daemon for anything more. Hover a screen to read it; click it to open the name's card, or the Portfolio tab for a count.

**Sun and weather.** The office light follows the real sun over the home region's city: night below -6 degrees, twilight, a golden hour under 10 degrees, cloud graying the day. It eases over 2 s when the clock or the sky changes. Shadows on the street point away from the sun and vanish at night; the sun throws a warm patch on the floor inside the glass it shines through, deeper the lower it stands, and the west or east blinds close while a low sun faces them (in the morning in the east, in the afternoon in the west), opening once it sets or clouds over; the patches and blinds ease to a new strength in under a second (at once under reduced motion), while a lamp's glow switches between its day and night strength the moment the sun crosses -6 degrees, and the lamps fade to their dimmer lunch-break glow and back over about a second. With "Office light follows the hour" off, the sun holds at solar noon under a clear sky, but rain, fog, thunder and heat still follow the weather. In real time, with motion not reduced, the page itself asks Open-Meteo (`api.open-meteo.com`) for the city's current weather every 30 minutes, sending only the city's latitude and longitude; a preview hour, reduced motion or a failed call uses a made-up sky seeded by the day (0 to 2 short showers). A failed call keeps the last reading for 3 hours. Rain brings umbrellas, people sheltering under awnings, a wet road and streaks on the north glass; a thunderstorm adds a short flash at most every 20 s (none under reduced motion, no sound); fog hazes the far blocks and turns car headlights on; at 33 degrees with the sun up, walkers wear hats and keep to the shade. The header shows a small weather chip beside the clock while a live reading is shown (not on a phone). The settings' outbound list names this call.

**Market rhythm.** The office keeps the home market's calendar, never a made-up one. On a weekend or a market holiday only the alert clerk and the assistant are in, and the agents whose focus names a market that still trades (crypto), plus anyone with a real run; every other desk and room goes dark, and the lobby screens say when the market reopens. On a trading day people walk in through the street door between 07:00 and 08:15 and go home between 17:00 and 19:00, each at their own minute; a run that is still going keeps its person at the desk with the lamp on, and a run started after hours brings its person in and sends them home when it ends. Nobody leaves their desk in the first minutes after the open. In the closing auction the free people stand and watch the lobby screens, and after the close the afternoon coffee window opens again and chats come sooner. A hard drop in the home index (the daemon's own notice, while the session is open) gathers two or three free people at the lobby screens, at most once every half hour, and a close well above the previous one makes one person raise both hands. In report season people from other rooms visit the library now and then. The derivatives' expiry Thursday keeps the trader and the risk analyst at their desks all session, and a held name's ex-dividend day (read once a day from the events feed) keeps the agent that hunts income at its desk until noon (where the office has no lunch break, as in the US, until the close), with a calendar on its desk and the date circled; without such an agent the analyst stays at theirs. Each says why in its hover label. The office as a whole counts as shut, with the lobby dimmed and the alert desk saying the markets are closed, only once the home market and every other market you have switched on have shut; crypto never closes, so while it is switched on (`/profile enable crypto`) the office stays open, and with it off, only the markets you kept decide.

### The street and the city

The office sits on a real block of the home region's city. A Vietnam home draws Ho Chi Minh City's financial district: Hàm Nghi running past the front door between Hồ Tùng Mậu on the west and Hải Triều on the east (each street carries its name plate), the landmark tower one block behind the frontage across the road, and Bến Bạch Đằng park on the near side. A US home draws Lower Manhattan: one-way Broadway with its bike lane between Rector Street and Exchange Place, a stepped glass tower carrying the board across the road, Bowling Green on the near side, yellow cabs and a street food cart. Any other region draws Ho Chi Minh City. Street, stop and park names are the city's own and never translated; shops, vehicles and uniforms carry no real brand or logo. Drag to look along the whole street at any zoom: the parks on both sides, the blocks beyond and the tower to its crown. In 3D, − zooms out past the floor until the whole street fits.

What is real and what is ambience:

- **Ambience.** The traffic (in Ho Chi Minh City with its habits: motorbikes slip between the cars, bunch ahead of them at a red light and leave first, and rush hour jams; in New York mostly cars and cabs keeping their lanes), the people on the pavements, all by the hour: denser at the morning and evening rush, more people on foot through the lunch hour (in Ho Chi Minh City, the exchange's midday break) with a queue at the food shops' doors, quiet late at night. After dusk the street lamps, shop signs, city windows, the tower's floors and the vehicles' lights come on one by one with the sun, and each shop pulls its shutter down and turns its sign off at its own closing hour. Also the school run, deliveries, the parks and their exercise hours, the street vendors, the birds, dogs and cats, the shops opening and shutting by their hours, a guard walking the frontage late at night, and the decorations for Tết, Mid-Autumn, National Day and Christmas in Ho Chi Minh City, and for the Fourth of July, Thanksgiving and Christmas in New York. None of it stands for work, and none of it reads your data.
- **Real.** The sun and the weather (above); the market's calendar and hours, which set the office's day; and the office's rented LED board on the building across the road, which shows the product's name and the index rows of the page's market overview, from the page's own once-a-minute read. Its line is built from the reads since the page opened and says the time of the last one; outside a session it says closed, at the lunch break it says so, and a preview hour leaves it as it is. A person who crosses the street on an errand (above) is a real member of the office, and is shown as out.
- **The clock.** The street keeps the office clock: the home market's zone, else your `[locale] timezone`. A hidden page stops it, and on return it is rebuilt from the clock, never replayed. With reduced motion it stands still where the clock put it.

**The building crew.** A receptionist at the front desk on trading days, a cleaner who empties the bins and mops the corridor late in the afternoon (the "Wet floor" sign moves with the mop, and walkers go round it), and a guard at the gates who walks a round after dark. They are scenery, not agents: no menu, no status dot, no click; Tab skips them, the text list leaves them out and their label shows only their role.

**The lift.** One car runs between the two floors. Whoever rides it presses the call button, waits for the doors, and the floor indicator follows the car; the assistant's visit to an agent that just finished goes up this way.

**Small talk.** Two free colleagues on the sofa trade lines picked to fit the moment, such as rain, the lunch break, a down day, a Friday or a holiday. The lines come from fixed phrase tables, never a model; they never repeat the last pair and never say a number.

**Credits.** Settings > Data and connections > Credits names the map data (OpenStreetMap), the weather (Open-Meteo), the icons and every reference photo the streets were drawn from. The page ships none of the photos.

### Keys, screen readers and attention

Single keys work when the cursor is not in a text field, no dialog is open and no modifier is held: `/` or Cmd/Ctrl+K go to the command box (Cmd/Ctrl+K works from inside a field too, and `/` on an empty box starts a command with the `/` already typed); `1`, `2`, `3` and `4` open Today, Portfolio, Ideas and Market; `R` returns to the agent or ticker you were viewing; `B` the bell; `J` the jobs; `C` the chat; `I` Focus; `[` and `]` the previous and next agent; `?`, or the "?" button in the header, lists them all; Esc closes what is open or lets go of a follow. While the scene has the keyboard, the arrow keys, Tab, Enter, Space and Esc are the scene's own (above) and the letter keys still work. With the bell open, Up and Down choose a request, and `Y` approves it once or `N` denies it, only on the request that is outlined, and its buttons print the key. "Remember" has no key, the approval card inside the chat ignores these keys, and a stray key anywhere else approves nothing.

The page is built to be used without a mouse: every control shows a focus ring, a skip link leads to the information panel, the scene is one keyboard application with a plain-text list of who is doing what (it appears when you tab into it, and each entry opens what that person is doing or what needs you), and following or stepping to someone is announced. A new approval or a broken stop is announced to screen readers too. Dialogs trap focus and give it back.

How loudly the page tells you something follows the weight the daemon gives the event. A quiet event only moves the scene. A slightly louder one brightens the person's bubble for a few seconds. The next level also lights the dot on the bell and, while the chat is closed, on the chat button below; that dot then means "something new", not only an unread message. The loudest events can also send a browser notification, if you turned that on in Settings > Display (the browser asks permission only when you switch it on). A soft two-note chime, if you switched it on, plays only for a new approval request or a broken stop: once for each, and never more than once in 10 seconds. The tab title carries a count and the tab icon a dot while something needs you, meaning an approval waiting or a broken stop you have not seen yet. A clarifying question, a pairing request or a spent budget gives the notification and the dots but not the title or icon. Chime and notifications are off by default and kept in this browser.

### Narrow screens and touch

Below 900 px wide the page shows one pane at a time, switched with a bar under the header: Office, Information, Chat. A wider screen keeps the chat docked beside the rest. Opening a card (a ticker, an agent, a tab) brings Information forward; "See" on a run brings the Office forward, zoomed into that run's room; sending a message or choosing Chat brings the chat forward, and its close button goes back to the pane you came from. Nothing switches panes by itself, so a live event never pulls you away. Information opens as a glass bottom sheet over the office (tap its handle to hide it); Focus and its toggle are off at this width.

On a wider screen the office fills the page and the information panel floats over it as glass. The
panel's blocks are glass too.

- The page opens with the floor centered in the part of the office the panel leaves clear. It stays
  centered while you resize the window or the panel changes, until you move the camera yourself.
- The arrow at the panel's head folds it into a strip of icons at its corner, so the whole scene
  shows. The strip's own arrow opens it again.
- The header's Office | Focus switch (`I`): Focus hides the office entirely, so the information fills the page at
  a comfortable reading width, with the chat still docked beside it. The scene is not even loaded or
  running, which saves processor and graphics work on a small or slow machine. Behind the glass you see
  a soft, blurred picture of the office as you left it; open the page straight into Focus and it
  shows the bare floor plan instead. The picture never moves. The 2D | 3D switch, the
  clock and the weather leave the header with it. Your choice is kept in this browser. Pressing the
  key or the toggle again brings the office back; "See" on a run does the same and zooms into its
  room.

Below 600 px, on a phone, the header trims to what fits: the brand word and chip icons go, the running
chip shortens, and the clock stays as a compact button. Popovers fill the width, Settings goes full
screen and the reader drops its contents column. On any narrow screen the floor is never drawn
smaller than one screen pixel per world pixel, so you reach the rest by panning, and a hint says so.

Touch works as a mouse does: drag with one finger to pan and pinch with two to zoom. A first tap on a person, their tag or anything with a tip shows what hover would show, and a person greets; a second tap on the same thing, or a long press on a person, opens the ring. A tap on empty floor closes the label, the ring and a follow. Follow someone from their ring; everything you read on hover has a tap.

### Display preferences

Theme (light, dark or follow the system), the colors for up and down (green up or red up), motion (full, reduced or follow the system), the level of detail (above) and the office light are kept in this browser and apply at once. Reduced motion stills the characters and pets except for blinking, holds the office's dust, ribbons, LED strip, rack lights, approval light and bubbles still, stops the ticker scroll, pings and flashing prices, and runs the clock preview at normal speed; bubbles still update. Language, home market and time zone are the daemon's own settings (they change the brief and Telegram too) and need a restart. The home market picks the market that leads the brief and the default screen, and the city outside the office; the book keeps the currency it started in, and if the new home market is switched off in your profile, `/profile` and the brief remind you to turn it on. The browser also remembers the lamps you switched off, the 2D or 3D choice, the Focus layout, the Market tab's region, an update you put off, and the chime and notification choices; none of it goes to the daemon.

Internals: [dev/operations.md](dev/operations.md).

See also [safety and approvals](safety.md), [budgets](budgets.md), [trading](trading.md), and the
[`config.toml`](configuration.md) and [command](commands.md) references.
