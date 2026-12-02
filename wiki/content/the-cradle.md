---
path: /the-cradle
keywords: unsung, the unsung, cradle, the cradle, end boss, final boss, last boss, boss, door, echo, echoes, crown, lullaby, choir
aliases: The Unsung, End boss, Echo of the Unsung
---
Beside the stair, below the lands that have a map, there is a door. Behind it sleeps **the Unsung**: the thing the Choir was singing to sleep, if you have listened to [[Zones|the Lords]] on your way down. It is the strongest single fight in the game, and it is not the end of anything: it stands beside the climb, never in its way, and the stages go on past it.

## The door

You see the door from best stage {{fmt(UNSUNG.sight)}}, shut, on the Dungeons tab and off the edge of the world map. It opens once your best stage reaches {{fmt(UNSUNG.from)}}, and stays open through every [[Prestige|prestige]] and [[Ascension]]. Going in is free, and there is no limit on the tries.

Its card tells you how you stand: about how many stages short of felling it your hero is now, and how long he would last against it without food. Both follow the run you are in, so look at it, and go in, when your run has climbed as far as it will and your [[Camp|camp]] is at its best.

## The fight

- It is one fight of {{UNSUNG.timeMs / 60000}} minutes, begun at full health. Your hero fights by himself, as everywhere; strikes help, and you can win without any.
- At half its health it **rises**, and hits {{UNSUNG.risenBlow}} times as hard from then on. However strong you are, both its forms have to be fought.
- It is as strong as the stage bosses a tenth past its door. A hero whose best stage is about {{fmt(UNSUNG.from * UNSUNG.reach)}} has the attack to fell the one at stage {{fmt(UNSUNG.from)}} in time.
- Its blows are {{UNSUNG.blow}} times a stage boss's, so they count again. With about 25 of your best dishes along, attack decides the fight; without [[Food|food]] you need some 30 to 50 stages more. The [[War Tree]]'s Bulwark needs far fewer dishes, its Blade gets a little deeper, and from your second [[Ascension]] you can keep a build for this.
- If the time runs out or your hero falls, nothing is lost. The most you took of its health is kept, and he goes back to what he was doing.
- **Give up** ends the try, and so does closing the game. It is never fought while you are away. While it lasts your hero can't travel, enter a dungeon, challenge the Titan or prestige.

## When it falls

- It pays as a boss's first fall does, and its fall is a **record**: your tokens grow ×{{BASE.recordMult}} stronger, for good.
- The first time it leaves its **crown**. Your hero puts it on, in his helm's place; Settings, beside your capes, takes it off and puts it on again. It is only a look, and your clanmates see it.
- The first time also brings the [[Medals|medal]] {{ACHIEVEMENTS.find(a => a.id === 'lullaby').name}}: {{ACHIEVEMENTS.find(a => a.id === 'lullaby').reward}}.
- Your Chronicle and your clan's life keep the day.

## The Echoes

It never sleeps long. When it has fallen, an **Echo** of it stirs {{fmt(UNSUNG.step)}} stages deeper, behind a door of its own: the first at stage {{fmt(UNSUNG.from + UNSUNG.step)}}, the next at {{fmt(UNSUNG.from + 2 * UNSUNG.step)}}, and on. Each is again as strong as the bosses a tenth past its door, is fought in the same way, and is a record when it falls.
