<div align="center">

# VoidStonks

**A Warframe companion for trading and farming that reads your game screen, so it also works
on Linux, on console and on your phone.**

[voidstonks.com](https://voidstonks.com) · [Tour and download](https://voidstonks.com/about/) · [Releases](https://github.com/edelaf01/voidstonks/releases)

</div>

It started as a recruitment message generator and grew into the tools you keep open while you
play: what your stuff is worth, which relic to crack next, and whether a riven is any good. It
never touches the game and only looks at the screen you share with it.

## Scanner

Share your Warframe window once and leave it running. It figures out which screen you're on
and reads it without any setup.

Open your inventory and it goes through it page by page, counts included.

![The scanner reading the prime parts inventory](.github/readme/scanner-inventory.jpg)

When you pick a relic it remembers which one, and takes it off your inventory once the rewards
come up.

![Equipping an Axi A6 relic and the app detecting it](.github/readme/relicrun.webp)

On the reward screen it shows you which part is worth the most, in platinum and in ducats, and
how many of each you already have.

![The rewards detected, with the best pick highlighted](.github/readme/liverelicrewards.jpg)

On console you can do the same with your phone: open the site, point the camera at the TV and
take the picture.

![Scanning the reward screen with a phone](.github/readme/mobile.webp)

After the mission it reads the summary and adds your loot to the inventory, so there's nothing
to scan again. And when you're rolling a riven, it prices every new roll as it shows up and
puts it next to the one you have.

![A riven detected and priced during a reroll](.github/readme/rivengrader1.jpg)
![The new roll compared with the current one](.github/readme/rivengrader2.jpg)

## Inventory

A side panel for your prime parts and relics, with a price next to everything. You can see what
the whole lot is worth and which sets are climbing or dropping. For each relic, it shows how
many runs it takes to finish a set and what it earns you per run.

<table>
  <tr>
    <td><img src=".github/readme/invmanagement.webp" width="380" alt="Prime parts with their prices and set trends"></td>
    <td><img src=".github/readme/invmanagement-relics.webp" width="380" alt="Relics sorted by runs to finish a set"></td>
  </tr>
</table>

## Relics and sets

Look up a relic, choose the refinement and how many of you are going, and you'll see what's
inside, what each part goes for and whether you're better off opening it or selling it intact.
Drop a part on the set tracker and it tells you how many runs it usually takes to get it.
Each set has a price history chart, and a "sell now" list groups the parts worth selling by set.

![Relic lookup and set progress](.github/readme/setsrelics.gif)

<table>
  <tr>
    <td><img src=".github/readme/sethistory.webp" width="380" alt="Saryn Prime set price history"></td>
    <td><img src=".github/readme/sellnow.webp" width="380" alt="Parts worth selling now, grouped by set"></td>
  </tr>
</table>

## Rivens

Pick a weapon to see what its rivens go for (unrolled, rolled and listed on warframe.market)
and which stats people want on it. Type in your riven, or let the scanner read it, and you get
a price range and a grade for each stat. It also tells you whether locking a stat is worth the
kuva.

There's also a daily page of market curiosities and the stats that are in demand right now.

![Riven market curiosities of the week](.github/readme/riven-curiosities.gif)

<table>
  <tr>
    <td><img src=".github/readme/riven1.png" width="380" alt="Riven prices and stat guide for a weapon"></td>
    <td><img src=".github/readme/riven2.png" width="380" alt="A riven appraised with its price range and grades"></td>
  </tr>
</table>

### How the price is worked out

Whether a stat is good depends on the weapon. First it looks at what people actually pay for
each stat on that weapon. If the weapon barely sells, it leans on what those stats are worth
across all weapons. Then it checks how close each roll came to its maximum, and whether the
negative hurts something that weapon needs or something it couldn't care less about. All of
that gives the riven a score.

That score is placed among the rivens for that weapon that really sold, somewhere between the
cheap ones and the best ones, and that's your price range. None of this needs machine
learning. The model is a second opinion on top: it was trained on real auctions and runs in
your browser (it downloads the first time you appraise a riven).

Don't read the number too literally. Two almost identical rivens can sell for very different
prices, so the range is what matters, and the typical miss is around half the price. The whole
method, with the numbers behind it, is on the site:
[How a Riven is appraised](https://voidstonks.com/riven-appraisal.html).

## Farms

The fissures open right now, the bounties worth doing, the arbitration schedule and the Coda
and Tenet weapon rotation. A Traders view covers Baro, prime events and unvaults. Set an alarm
for whatever you're chasing and it'll let you know when it's up.

<table>
  <tr>
    <td><img src=".github/readme/farmstab-alarms.webp" width="380" alt="Weapon rotation, alarms and bounties"></td>
    <td><img src=".github/readme/farms-traders.webp" width="380" alt="Varzia and Baro Ki'Teer in the Traders view"></td>
  </tr>
</table>

## Vosfor

If you have arcanes you don't use, it tells you whether to sell or dissolve them, which Loid
pack gets you the most platinum for your Vosfor, and how many packs you'd have to open for the
arcane you want.

![Loid packs and target arcane odds](.github/readme/vosfor.webp)

## Ducats

Your prime parts sorted by how many ducats they give against what they'd sell for, so you know
what to bring to Baro and what to put on the market.

![Ducats against platinum for your prime parts](.github/readme/ducats.gif)

## LFG

Recruitment messages for the runs that need them. Write one on your phone and pick it up on
your PC with a four-digit code.

![Writing a recruitment message for an Eidolon hunt](.github/readme/lfg.webp)

## My orders

Manage your warframe.market orders in the desktop app. You log in directly to warframe.market
from the app, never through VoidStonks servers. On the website, warframe.market login and "My
orders" are under construction.

## Your data

On the website nothing reads your game files or hooks into the game, and warframe.market login
is under construction. Your inventory and settings stay in your browser. There's no VoidStonks
account and nothing is tracked. Prices are collected a few times a day by scheduled jobs and
served from a cache, so the app never hits warframe.market from your browser. In the desktop
app, you log in directly to warframe.market from the app, never through VoidStonks servers, and
that login stays on your machine.

## Where it runs

On the web at [voidstonks.com](https://voidstonks.com), on desktop or phone. There's also a
desktop app for Linux and Windows ([desktop/](desktop/README.md), builds on the
[releases page](https://github.com/edelaf01/voidstonks/releases)), and the
[About page](https://voidstonks.com/about/) lists what it adds over the web version. An
optional browser extension lets the scanner copy results to your clipboard while the game has
focus ([extension/](extension/README.md)).

## What's in this repository

| Folder | |
|---|---|
| `deploy/` | The app itself. There's no build step; CI only minifies it before publishing. |
| `desktop/` | The desktop build. |
| `extension/` | The clipboard extension. |
| `tests/` | Tests, run on every push. |
| `scripts/`, `scripts-actu/` | Jobs that update game data, prices, set history and market stats. |
| `.github/` | Workflows (prices, content, set history, curiosities, riven model retraining, tests, deploy, desktop build) and the pictures in this README. |

To run it locally:

```bash
pnpm install
pnpm dev:site    # serves deploy/ at http://127.0.0.1:8080
pnpm test
pnpm lint
```

## Feedback

If something breaks, open an issue. If the scanner read something wrong, record it
(DIAG → RECORD, then ZIP) and attach the file. It has the frame and what the scanner saw, and
that's what we need to fix it.

<div align="center">
  <i>Fan-made tool, not affiliated with Digital Extremes.</i>
</div>
