# Fantasy Idle

A browser idle RPG in the spirit of Melvor Idle: name your hero and pick a look, train eleven skills
at Melvor's pace (level 99 is hundreds of hours, and earns the skill's cape) and master every action
in them, upgrade the gear the fight drops, fight through ten zones and an endless Abyss, clear eight dungeons, face
the hourly Titan, build an agility course, fill a bestiary, and prestige for
permanent power and a rank worn as the hero's cloak. Daily crates (every seventh a great one) and
weekend events bring bonuses, Festival Tokens and an event shop. Painted places, pixel sprites,
synthesized sound; it plays on a phone too. Optional accounts add cloud saves, clans with a weekly shared boss,
and opt-in leaderboards. Plain JavaScript (ES modules, no build step), with an Express API on PostgreSQL.

**Play:** [fantasyidle.com](https://fantasyidle.com), with the player wiki at [wiki.fantasyidle.com](https://wiki.fantasyidle.com)
(the server: [below](#the-server-fantasyidlecom)).

**Docs:** [Game design](docs/DESIGN.md) · [Roadmap](docs/ROADMAP.md) ·
[Research report](docs/reports/Fantasy%20Idle%20game%20design%20research.md) · [Research notes](docs/research_notes/)

## Play locally

The game is static files, but ES modules need to be served over HTTP (opening `index.html` directly
won't work):

```bash
python3 tools/serve.py   # or: npx serve .   (or python3 -m http.server 8000, then reload with Ctrl+Shift+R after a change)
```

Then open the printed URL. On a local host (localhost, 127.0.0.1, *.localhost, *.test) add `?dev=1` to unlock every tab and mini-game immediately, and
`?dev=1&event=guild_fair` (or `harvest_festival`, `titans_fury`, `miners_rush`, `gold_fever`, `lucky_paws`) to run a weekend event
now. On a local host the game plays as a guest without asking (the live site asks for an account or a
guest's game); without the API the login dialog says cloud saves aren't available on that server.

## The API (cloud saves, clans, leaderboards)

`api/index.js` is an Express app deployed as a Vercel serverless function (`vercel.json` routes
`/api/*` to it and runs it in Frankfurt, `fra1`). It needs:

- a Postgres database: `DATABASE_URL` or `POSTGRES_URL`, a pooled connection string — tables are
  created on the first request
- `JWT_SECRET` — **required in production**; the API refuses to sign tokens without it

On Vercel, both are set by the owner, once:

1. Project `fantasy-idle` → **Storage** → **Create Database** → **Neon** (free plan), region
   **Frankfurt** (next to the function), then **Connect Project** for Production and Preview. Leave
   Development unticked: `vercel link` would copy the database password into the deploy folder.
2. Project → **Settings** → **Environment Variables**: `JWT_SECRET`, a long random value (for example
   from `openssl rand -hex 32`), for Production and Preview.
3. Deploy again (below): a deployment keeps the variables it was built with.

https://fantasy-idle.vercel.app/api/health then answers `{"ok":true,"db":true,"secret":true,"game":true}`;
a `false` names the missing part (`game`: the function could not load the game's stat code).

**A gift to a player** (gold, essence or diamonds) is one row in the database. In Vercel → Storage →
`fantasy-idle-db` → Open in Neon → SQL Editor (the label in the key makes a second run give nothing):

```sql
INSERT INTO rewards (user_id, kind, payload, created_at, dedupe)
SELECT id, 'gift', '{"gold":12000000,"text":"A gift from tufan"}', (extract(epoch from now()) * 1000)::bigint, 'gift:' || id || ':first-gold'
FROM users WHERE username = 'PlayerName'
ON CONFLICT (dedupe) DO NOTHING;
```

(The name exactly as the account spells it: names are one account whatever their case now, but two older
accounts could differ only in case, and a match in any case would pay both.)

The player's game claims it at its next cloud save or load (a reload at the latest), adds it and shows a
card; each gift is paid once. Gift gold is that run's, like all gold.

**Flags.** A save with numbers no save can reach flags its account at once (DESIGN §3.17): for 30 days its clan attacks
count for at most 1% of the boss, its fights at the Endless Hydra stay out of the clan ranking, and it is left off the
leaderboards. A number that grew faster than play allows, inside the ceilings, is only listed (`flag_reviews`, mailed each
week: below). To flag an account by hand after a look (`"by": "owner"`: it stands its 30 days whatever the check's version):

```sql
UPDATE users SET flags = (COALESCE(NULLIF(flags, ''), '[]')::jsonb || jsonb_build_array(jsonb_build_object(
    'at', (extract(epoch from now()) * 1000)::bigint, 'reason', 'flagged by the owner after review', 'by', 'owner')))::text
WHERE username = 'PlayerName';
```

`UPDATE users SET flags = '[]' WHERE username = 'PlayerName';` clears an account's flags, and
`SELECT username, flags FROM users WHERE flags <> '[]';` lists the accounts with any.

The API imports the game's own stat code (`src/core/power.js`, ES modules — `src/package.json` marks
them as such) so that clan damage and leaderboard numbers are computed on the server from the stored
save. It needs Node 20.19+ or 22+.

| Endpoint | What it does |
|---|---|
| `POST /api/register`, `POST /api/login` | accounts (bcrypt, JWTs valid 30 days); a sign-up gives an email, and the account plays once the code mailed there is entered (until then a login answers 409, `pending`); an address that has an account gets the same answer, and its owner a line instead |
| `POST /api/verify`, `POST /api/verify/resend` | the sign-up code (6 digits, 15 minutes, 5 tries), and another one (once a minute, 5 an hour) |
| `POST /api/password/forgot`, `POST /api/password/reset` | a code to the account's email, then a new password (the same answer whether an account has the address or not); a new password ends every session before it, and the address hears of it |
| `POST /api/account/signout-all` | "Sign out everywhere": every session of the account ends (its tokens' version goes up) but the asking device's, which gets a fresh token |
| `POST /api/account/delete` | "Delete my account", with the password: every row tied to the account goes, and its clan keeps what it was given |
| `POST /api/save`, `GET /api/load` | cloud save; load returns the server's clock for offline time; uploads are checked for plausibility and flagged, never rejected; both say the clan's banner |
| `GET /api/clans`, `POST /api/clans`, `POST /api/clans/join`, `POST /api/clans/leave` | find, start, join and leave clans (up to 20 members) |
| `GET /api/clan`, `POST /api/clan/attack`, `POST /api/clan/kick` | your clan, its weekly boss, board and banner, its place in the week's ranking and your fights at the Endless Hydra; an attack as it was fought (the strike times; the damage is computed on the server; 3 a day, banked up to 6; with `endless: true` one of the 2 a week at the Hydra, at the weekend); the owner removes a member |
| `POST /api/clan/words` | the clan's description and "looking for" line, changed by its owner (no links, handles or invite codes) |
| `GET /api/clans/ranking` | the week's clan ranking, one table by the levels felled and then the Hydra's depth (`CLAN_TABLE.from` in `src/data/social.js` says from which week; the fields for each division stay, for older pages), and last week's crowns |
| `GET /api/rewards`, `POST /api/rewards/claim` | clan rewards paid before October 2026 (the clan banner took their place), claimed once |
| `POST /api/gifts/claim` | the owner's gifts to a player (below), claimed by the game when a save or load says some wait |
| `POST /api/leaderboard/consent`, `GET /api/leaderboard` | opt in or out; boards by best stage, total level, Titans or dungeon clears |

## The server (fantasyidle.com)

Since October 2026 the game runs at **https://fantasyidle.com**, and its wiki at **https://wiki.fantasyidle.com**,
on the owner's RackNerd VPS (Ubuntu 24.04, 2 cores, 2 GB, `75.127.4.7`) behind Cloudflare (DNS, proxy, HTTPS). It
started with a fresh database; the Vercel site below is the old one, kept as it was.

- **Access:** SSH as root with a key only (passwords are refused): Claude Code's `~/.ssh/fantasyidle_ed25519` or the
  owner's `~/.ssh/id_ed25519`, the server's key pinned in `~/.ssh/known_hosts_fantasyidle`
  (`SHA256:ab8cloJyK4pnTBqAHsnpVPjVpO7JpC5UQmLgQkRUL64`). RackNerd's web console still takes the root password.
- **Safety:** the firewall lets in SSH from anywhere and the web only from Cloudflare's addresses, so nobody reaches
  the game around Cloudflare and the visitor's address it reports can be trusted (the API's login limits count it);
  fail2ban; security updates install themselves.
- **What runs:** nginx serves the game's files and the wiki, and passes `/api/` to the API (systemd
  `fantasyidle-api`, Node 22, `deploy/vps/server.cjs`), which uses a local PostgreSQL 16 (`fantasyidle`, by its
  socket). Its settings are in `/etc/fantasyidle/api.env`; the JWT secret was made there and never leaves it.
- **Backups:** every night at 03:30 UTC (`fantasyidle-backup.timer`) into `/var/backups/fantasyidle`, 14 days kept,
  then encrypted and copied to the owner's Google Drive (`deploy/vps/backup.sh`, folder `fantasyidle-backups`: 30
  nightly copies, the first of each month for a year). They are encrypted with age to the owner's key: its public half
  is `/etc/fantasyidle/backup-recipient.txt`, and the private half, which alone can read them, is
  `~/.config/fantasyidle/backup-key.txt` on the owner's Mac (a copy in their password manager). rclone reaches Drive
  with scope `drive.file` (only the files it made; `/etc/fantasyidle/rclone.conf`, and the Mac's in
  `~/.config/fantasyidle/rclone.conf`). A failed night, or no fresh copy on Drive by 07:00 UTC, mails the owner
  (`deploy/vps/backup-alert.sh`, to `OWNER_ALERT_EMAIL` in `api.env`); a restore drill runs on the 1st of each month
  (`deploy/vps/restore-drill.sh`). A copy from Drive is read with `age -d -i ~/.config/fantasyidle/backup-key.txt`.
- **Staging:** a private copy of the game at `staging.fantasyidle.com` (its own API on port 3001, its own database
  `fantasyidle_staging` restored from a dump, its own token secret, no mail), where each change is rehearsed before it
  goes live: `deploy/vps/stage.sh` deploys a commit there, and on the server `deploy/vps/staging-setup.sh data`
  refreshes its data and `staging-setup.sh link` prints the private link that lets a browser in. Before a landing,
  `bash /srv/fantasyidle-staging/current/deploy/vps/rehearse.sh` (as root; `--no-data` keeps the data as it is) runs the
  rehearsal over a fresh copy of the live data: every save through the new code and back into the old one (the release in
  `/srv/fantasyidle/saved/`), the growth check and flags, completion and the server's numbers, old against new, and the API
  tests, this version's and the old version's against this server (the ones a landing means to change are listed in
  `deploy/vps/rehearse-expected.txt`), in databases it makes and drops. It prints numbers and test names, nothing of
  any account. `node tools/rehearse-browsers.mjs` on the Mac plays staging in Chromium, WebKit and Firefox.
- **Cloudflare:** a token for fantasyidle.com only (DNS, SSL and Certificates, Zone Settings), made by the owner, in
  `~/.config/fantasyidle/cloudflare-token` on the owner's Mac; never print it or commit it.
- **Mail:** sign-up codes and password resets go out through Resend (`api/mail.js`) from `noreply@fantasyidle.com`:
  the domain is verified there (region Ireland; its DKIM, sending and DMARC records are in Cloudflare's DNS), and
  the key, made by the owner with sending access to fantasyidle.com only, is `RESEND_API_KEY` in the server's
  `/etc/fantasyidle/api.env`. Without it a sign-up is made but its code can't go (the dialog says so).
- **The hourly look:** `deploy/vps/probe.sh` (`fantasyidle-probe.timer`, installed with each deploy, and once at the end
  of every deploy) comes in through nginx as a player does: the page, the API, and an upload as big as a save, which must
  be refused only for its missing account (401); and nginx's own log of the last hour. Anything wrong mails the owner, at
  most once in six hours. On 19 November 2026 a test of nginx's settings (`nginx -t -c` with a file of its own, which has
  no `user` line) gave nginx's folder for request bodies, `/var/lib/nginx/body`, to the user `nobody`: every cloud save
  failed for eight hours while the page and the small answers stayed fine. Test a config with `nginx -t` on the real one.
- **The owner's mail:** `OWNER_ALERT_EMAIL` in `/etc/fantasyidle/api.env` (absent: none of it is sent) gets the growth
  check's review list once a week, from `node api/review.js` run by a weekly timer (`deploy/vps/fantasyidle-review.timer`, Mondays, installed with each deploy) with the same settings: each account
  whose numbers grew faster than the check allows, by its username, with the numbers. It also gets one line on a day the
  game's mails reach 80 of the plan's 100 (every mail is counted in its UTC day).

- **The night's cleanup:** `fantasyidle-cleanup.timer` (04:30 UTC, an hour after the backup; a failure mails the owner) runs
  `node api/cleanup.js` as the API's user: sign-in counters a day old, email codes a minute past their time, sign-ups never
  confirmed after 30 days, flags past their 30 days (an account's last one stays), the boards' weekly copies older than this
  week and last, clan attacks and Hydra fights older than that once their week's ranking is stored, and old gifts to closed
  clans (folded into `clan_gift_totals`). DESIGN §3.17 says why each is safe. `node api/cleanup.js --dry-run` (with the API's
  settings, on staging first) says how much it would take, and takes nothing. `journalctl -u fantasyidle-cleanup` shows each
  night's counts. The journal itself, the API's log with it, is kept 30 days (`/etc/systemd/journald.conf.d/fantasyidle.conf`).
- **The team's tool:** `fantasyidle-team` on the server, as root (`api/team.js` run by `deploy/vps/team.sh`, which
  `provision.sh` installs; no web route, so nothing about it can be reached from outside). `list [search]` shows every clan,
  the newest first, with its words and owner, and marks words that break the rule on links; `clear <clan> --reason "why"`
  empties its description and "looking for" line (or sets them, `--description`, `--looking-for`); `rename <clan> --reason
  "why" [--name] [--tag]` renames it and rewrites every week's stored ranking row, which keep a clan's name; `restore <log
  number> --reason "why"` puts it back as that entry found it; `log` shows what was done. Each change writes `team_log` in the
  same statement, with the words it found, and mails the clan's owner what was done, why and how to ask again (`--no-mail`
  where the law says not to; `--no-copy` keeps the old words out of the log, for what must not be kept). `rename-player
  <username> --name NewName` and `close-account <username>` (it deletes the account as "Delete my account" does) work the same way.
  `handovers` says which clans are due to pass from an owner away 30 days, and to whom (`--apply` does it now; the game does it
  when a member opens the clan).

Deploy a commit (the game, its API and its wiki together; a release whose API doesn't answer is switched back):

```bash
deploy/vps/deploy.sh
```

The version before a big change is tagged (`pre-patch-8a53d4d`, 12 November 2026) and its release kept in
`/srv/fantasyidle/saved/`: `deploy/vps/deploy.sh pre-patch-8a53d4d` puts it back in about a minute.

A release writes its commit into `version.json` beside the page and into `src/version.js`: an open game asks for the
first now and then, and when it differs from its own, its top bar offers a reload (`src/ui/update.js`). Settings shows
the version a player runs.

Set up from nothing: `deploy/vps/provision.sh` on the server (packages, firewall, user, database, backups, the night's cleanup, the team's tool), then
`node deploy/vps/cloudflare.mjs` here (DNS records, the origin certificate, SSL "Full (strict)"), then the deploy.
On the server, `journalctl -u fantasyidle-api` shows the API's log and `runuser -u fantasyidle -- psql` opens the
database (a gift, below, is the same SQL there).

## Deploy (the old site, on Vercel)

Until October 2026 the live game was the Vercel project `fantasy-idle` (team "skinbaba1-3986's projects"), production at
https://fantasy-idle.vercel.app. It is not connected to Git: a deploy uploads exactly what is committed on
the branch, never `art/`, `runs/` or `shots/`:

```bash
rm -rf /tmp/fi-deploy && mkdir /tmp/fi-deploy && git archive claude/intelligent-einstein-y5i5iq | tar -x -C /tmp/fi-deploy
cd /tmp/fi-deploy && npx vercel link --yes --project fantasy-idle --scope skinbaba1-3986s-projects && npx vercel deploy --prod --yes
```

Without a database and `JWT_SECRET` (above) the API answers "Database unavailable", and on the live
site nobody can sign in: only guests can play there, each in their own browser.

## The wiki

https://fantasy-idle-wiki.vercel.app is the player wiki: a static site built from the game's own data by
`wiki/build.mjs` (see `wiki/README.md`), deployed as its own Vercel project, `fantasy-idle-wiki`. Every
table, number and picture comes from `src/` and `assets/`, so after a change to the game, rebuild and
redeploy it:

```bash
rm -rf /tmp/fi-wiki && mkdir -p /tmp/fi-wiki/src && git archive claude/intelligent-einstein-y5i5iq | tar -x -C /tmp/fi-wiki/src
cd /tmp/fi-wiki/src && WIKI_VERSION=$(git -C ~/Documents/idle2 rev-parse --short HEAD) node wiki/build.mjs --out /tmp/fi-wiki/site
cd /tmp/fi-wiki/site && npx vercel link --yes --project fantasy-idle-wiki --scope skinbaba1-3986s-projects && npx vercel deploy --prod --yes
```

`node wiki/build.mjs --serve` previews it at http://localhost:8010.

## Listings

The game is listed on other sites that show it in a frame, so each always plays what fantasyidle.com plays. Framed,
a new player is a guest at once (`EMBEDDED` in `src/main.js`), and a game played there is saved apart from the
site's own (browsers keep a framed page's storage per host site); an account plays the same game everywhere.

A listing's link can carry a tag, `https://fantasyidle.com/?src=reddit1` (`a-z`, `0-9` and `-`, up to 32): the game keeps
the first one it saw until an account is made, and the server counts each account made with it, nothing more
(`SELECT tag, count FROM signup_sources ORDER BY count DESC;`).

- **galaxy.click** (an incremental-games portal): its page links https://fantasyidle.com/ itself. Its form asks for
  a disclosure of generative AI in the developer's own words; tags, thumbnail and links are added after submitting.
- **itch.io** (https://impotentrage.itch.io/fantasy-idle, the owner's account, public since 24 October 2026): an HTML
  project whose uploaded file is `deploy/itch/index.html`, zipped alone, framing the live site at 1200×720 with
  fullscreen. Nothing needs uploading again when the game changes. The cover is 630×500; the AI disclosure there is
  graphics, text and code.

Both pages are the owner's: what they say and when they go public is theirs to approve.

A post or a listing that links the game rather than framing it can use the guest's link, https://fantasyidle.com/?play
(`src/core/door.js`): a new player starts as a guest at once, as in a frame, while the bare address keeps the sign-in
first.

## Tests and balance tools

Node 22+, no install needed (the API tests use the packages in `api/node_modules`):

```bash
node --test test/*.test.mjs test/*.test.cjs   # game logic, loot, endgame, skills, mastery, events, saves, API
node tools/pacing.mjs                           # hours of training to reach each skill level
node tools/simulate.mjs --hours=150 --seed=1    # plays the whole game headlessly, prints milestones
node tools/shots.mjs                            # screenshots at desktop and phone widths, checks layout
node tools/walk.mjs                             # every place, tab and special fight in WebKit, Firefox and Chromium, with its music
```

`tools/shots.mjs` serves the game itself, shoots the main tabs (or `node tools/shots.mjs combat,farming`,
or `--fresh` for a new player's first screens) into `shots/`, and fails if anything scrolls sideways or
the page logs an error. It needs Playwright once: `npm i --no-save playwright && npx playwright install chromium`.

The API tests use an in-memory store by default. To run the same tests against a real Postgres
(checks the SQL in `api/store.js`), install `pg` somewhere on `NODE_PATH` and point them at a
throwaway database — the tests drop and recreate the tables:

```bash
API_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/idle_test NODE_PATH=/path/to/node_modules \
  node --test test/api.test.cjs
```

Simulator options: `--no-dungeons`, `--no-titan`, `--farm-ladder` (farm instead of dungeons),
`--farm-ladder=push` (keep fighting at the wall), `--verbose`, `--snapshot=H`.

## Project layout

```
index.html, style.css   page shell and styles
src/game.js             Game class: state, tick and every player action (no DOM)
src/core/               XP curve, formulas, modifier pipeline, state/migration, saves, server-side power
src/data/               content tables: resources, skills, workshop, items, zones, dungeons, pets,
                        farming, agility, camp, perks, achievements, unlocks, events, mastery,
                        social settings
src/systems/            skilling, combat, dungeons & Titan, inventory, farming, agility, prestige,
                        camp, mini-games, offline, daily, events, mastery, clan rewards,
                        disclosure (which pieces of the screens a player has met)
src/ui/                 rendering and formatting
api/                    Express API for Vercel: routes, data layer, connection
test/, tools/           tests, simulator, pacing table
docs/                   design, roadmap, research
```
