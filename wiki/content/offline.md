---
path: /offline
keywords: small window, picture in picture, always on top, offline, offline progress, away, idle, afk, welcome back, cap, endurance, zipline, background, background tab, phone, save, saving, autosave, backup, backups, restore, cloud, cloud save, server, server save, account, sign in, log in, register, guest, play as guest, without an account, local storage, hard reset, wipe, saves
aliases: Offline progress, Saves, Cloud save, Backups, Welcome back
---
Fantasy Idle keeps playing while you are away. When you come back, the game works through the time you were gone with the same rules as play, behind a bar that shows it climbing, and a welcome-back report tells you what happened. This page also explains how your game is saved.

## What runs while you are away

Your hero goes on with whatever he was doing when you left:

- **Work in a skill:** he keeps at it, one action after another, until the time runs out or the materials do (a tool stops once it is made). The action he was halfway through is finished first.
- **The fight:** he goes on climbing with food, potions, the boss timer, falls and rests just as in play, so a fall early on costs a rest, not your whole absence. A [[Dungeons|dungeon]] keeps going clear after clear, and a lost run sends him back to the stage ladder. A fight with [[The Titan]] does not survive closing the game: it counts as a Give up (the damage done still pays its essence), and your hero goes back to what he was doing before it.
- **Nothing:** if he was idle, he rests at camp the whole time.

He only ever does one of these: a fight and a skill never run together.

The world keeps its own clock all the while. [[Farming|Farm]] plots grow, [[Daily crate|daily crates]] ripen, Titan attempts bank up, the bonfire burns down, mini-game boosts run out, and [[Weekend events|weekend events]] begin and end when they really did. Levels, medals, pets and capes earned on the way count from the moment they came. [[/mini-games|Focus]] works while you are away, since nobody is clicking, and so does the Auto prestige if you have earned it and switched it on ([[Prestige]]). Mini-game chances only come while you are there.

## The cap

Time away counts up to a cap of {{BASE.baseOfflineHours}} hours to begin with; any time past it is lost.

- The Endurance [[Perks|perk]] adds {{perkById('endurance').mods.offlineHours}} hours a level, up to {{perkById('endurance').max}} levels.
- The Zipline obstacle of [[/skills/agility|Agility]] adds {{obstacleById('zipline').mods.offlineHours}} h for each of its levels, up to {{MAX_OBSTACLE_LEVEL}}.

That makes {{BASE.baseOfflineHours + perkById('endurance').max * perkById('endurance').mods.offlineHours + MAX_OBSTACLE_LEVEL * obstacleById('zipline').mods.offlineHours}} hours at most. The Inventory shows your cap with your hero's numbers.

## Welcome back

Back after a while, a report greets you. It says how long you were away and, when that was longer than the cap, how much of it counted ("30h away, 24h counted"), what your hero did and where his run stands (the stage it climbed to, and how long it then held there), with what came of it: monsters defeated and stages gained, falls, dungeon clears and fragments, gilded monsters and bestiary stars, materials gained and used, gold, gear found or made, XP and levels, mastery, pets, uniques and plots ready to harvest.

Below it is a row of what is ready, each a tap away: a prestige and what it pays, crates to open, the Titan awake, skill points to spend and better gear to wear. A place that was waiting for its turn opens as you come back, and the report names it (see [[Places and unlocks]]).

After a day or more away, the report ends with what the world did meanwhile, a line each and only for what you have met: how far your [[/clans|clan]] has got with this week's boss and the banner that raises, the [[Weekend events|weekend event]] that is running or ran while you were gone (with the Festival Tokens you won), and this week's [[Trials|Trial]] with its laurel (and last week's, while its laurel still waits).

A long absence takes a moment to play through, so a bar comes first, with the time gone by, the stage and the gold climbing as it fills. If you close or reload the page while it runs, nothing is lost: the time away is simply worked through again the next time. With an account the game first looks at the save on the server, so only the game you will play is worked through.

## The fight in a small window

On a computer, Chrome and the browsers built on it can show the fight in a small window of its own that stays on top of everything. After your first prestige its button is in the top bar while the fight fills the screen, and beside the fight when it is folded into the page.
- The fight goes on in it while you use the game's other tabs, another tab or another app. Striking works there as in the page: click the monster, or press Space.
- With the game's own tab out of sight it plays quietly: only your own strikes are heard. Left alone for {{REST_AFTER_MS / 1000}} seconds it draws less, to spare your computer.
- Make it any size you like; a very small one shows only the two fighters and their health.
- Close it, or press **Bring it back** on the fight's tab, and the fight is in the page again.

Firefox, Safari and phones have no such window yet, so there is no button there.

## Background tabs and phones

A tab left in the background keeps playing. Browsers slow such a tab down, and the game makes up the time it missed as ordinary play. After a gap of more than a few minutes (a laptop asleep, a phone that set the page aside) the game replays the time as offline progress, with its report. If the page was already out of sight when the gap began, nothing opens while you are elsewhere: when you come back, a gap under an hour is one short line ("37m in the background: 354 monsters, 2 prestiges"), and a longer one is the report.

Time with the page out of sight does not count toward the breaks between new places ([[Places and unlocks]]). On a phone you can add the game to your home screen to play it like an app.

## Saving

With an account, your game lives on the game's server, as in any online game: any device you sign in on plays it. The game keeps a copy in the browser as you play, and uploads it every minute while the game is open and when you leave the page (Settings shows when it last did); **Save now** does it at once. When the game loads or you sign in, it plays the save on the server and never asks you to choose: the copy in the browser is kept only when it is that same game played further (the minutes since the last upload, say). If you played on another device in the meantime, the game carries on from there and tells you so. Time away is measured by the server's clock.

The game plays in one tab at a time: open it in a second tab or window and it plays there, while the first one stops (its **Play here** button takes it back), so the two never save over each other.

**Log out** (Settings) uploads your game first; the browser then keeps nothing of it, and signing in again brings it back. **Hard reset** wipes your game and starts it over, on the server too. It cannot be undone.

**Play as guest** on the sign-in plays without an account: the game is kept in that browser only. Settings keeps backups of it (every 10 minutes, on load, before each prestige and before a hard reset), and **Restore** brings one back. An account made or signed into later plays its own game, a new one from the title card or the one on its server: a guest's game is never moved to it (the browser keeps it among the backups). [[/clans|Clans and leaderboards]] need an account.

An account is made with a username, an email address and a password (8 characters or more, and not one of the most common, a run of keys like 12345678 or qwertyui, or your username). The game sends a 6-digit code to the address, and you start playing once you enter it (it may take a minute, and can land among spam; **Send a new code** sends another). If the address already has an account, the mail says so instead of bringing a code: sign in, or set a new password. Forgot your password? **Forgot your password?** under the log-in sends a code to your account's email, and with it you set a new one. Your email is never shown to other players.
