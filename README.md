<div align="center">

# VoidStonks

**A Warframe companion for trading and farming that reads your game screen, so it also works
on Linux, on console and on your phone.**

[voidstonks.com](https://voidstonks.com) · [Tour and download](https://voidstonks.com/about/) · [Releases](https://github.com/edelaf01/voidstonks/releases)

</div>

It started as a recruitment message generator and grew into the tools you keep open while you
play: what your stuff is worth, which relic to crack next, and whether a riven is any good. It
never touches the game and only looks at the screen you share with it. The desktop app can also
read the game's log, if you let it.

It runs in the browser and as a desktop app for Windows and Linux. Everything below works in
both unless it says otherwise, and [Web or desktop](#web-or-desktop) lists what changes.

## What to do today

The first thing you see when you open it: sets worth buying while they're cheap, relics you own
that match a fissure open right now, sets you're close to finishing, and whatever is about to
leave. It works with an empty inventory and gets better once you've added yours.

![Buy, farm and limited time suggestions for the day](.github/readme/today.webp)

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

On console you can do the same with your phone: open the site, tap Scan and take a photo of the
TV, or upload a screenshot you already have. You get the price of each part, how many the game
says you own, and a button to bring your inventory up to date.

<img src=".github/readme/phone-scan.webp" width="300" alt="Uploading a picture of the reward screen on a phone and getting the parts with their prices">

After the mission it reads the summary and adds your loot to the inventory, so there's nothing
to scan again. And when you're rolling a riven, it prices every new roll as it shows up and
puts it next to the one you have.

![A riven detected and priced during a reroll](.github/readme/rivengrader1.jpg)
![The new roll compared with the current one](.github/readme/rivengrader2.jpg)

## Inventory

A side panel for your prime parts and relics, with a price next to everything. You can see what
the whole lot is worth and which sets are climbing or dropping, and the Vault tab has the dates
when sets leave or come back. For each relic, it shows how many runs it takes to finish a set and
what it earns you per run.

<table>
  <tr>
    <td><img src=".github/readme/invmanagement.webp" width="380" alt="Inventory panel with its total value and a list of Prime sets to buy, each with its price and trend"></td>
    <td><img src=".github/readme/invmanagement-relics.webp" width="380" alt="Relics sorted by runs to finish a set"></td>
  </tr>
</table>

## Relics and sets

Look up a relic, choose the refinement and how many of you are going, and you'll see what's
inside, what each part goes for and whether you're better off opening it or selling it intact.
Drop a part on the set tracker and it tells you how many runs it usually takes to get it.
Relics you can only get in Tau, from Catulast, are marked so you don't go looking for them in
the usual missions. Each set has a price history chart, and a "sell now" list groups the parts
worth selling by set.

![A relic with its contents and prices, then a set with the relics that drop each part](.github/readme/setsrelics.webp)

<table>
  <tr>
    <td><img src=".github/readme/sethistory.webp" width="380" alt="Saryn Prime set price history"></td>
    <td><img src=".github/readme/vault.webp" width="380" alt="Vault tab with the sets in Resurgence and the ones just vaulted"></td>
  </tr>
</table>

## Rivens

Pick a weapon to see what its rivens go for (unrolled, rolled and listed on warframe.market)
and which stats people want on it, with a chart of how the price has moved. Type in your riven,
or let the scanner read it, and you get the card with a price range and a bar for each stat that
shows how good the roll is. It also tells you whether locking a stat is worth the kuva and what
you'd get by splicing two of them. When the scanner reads a new roll, you can compare the two.
You can also share your riven as a link or as an image.

There's also a daily page of market curiosities and the stats that are in demand right now.

![Riven market curiosities of the week](.github/readme/riven-curiosities.gif)

<table>
  <tr>
    <td><img src=".github/readme/riven1.webp" width="380" alt="Rubico riven prices, price chart, wanted stats and lock advice"></td>
    <td><img src=".github/readme/riven2.webp" width="380" alt="A Torid riven appraised, with its card, price range and stat bars"></td>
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

Pin a Prime set as a goal and it lists the parts you're missing, which of your relics can drop
them now and where to get the rest.

The Weekly view has what Teshin, Bird 3, Yonta and Palladino sell this week and what it costs,
and what Acrithis and Natahgasa may have. It also shows what's coming next where the rotation is
known. Tick off each one as you visit them. The list clears itself on Monday with the weekly reset.

<table>
  <tr>
    <td><img src=".github/readme/weekly.webp" width="380" alt="Weekly vendors with this week's item, its price and the coming weeks"></td>
    <td><img src=".github/readme/goals.webp" width="380" alt="Nidus Prime pinned as a goal with the relics that drop the missing part"></td>
  </tr>
</table>

<table>
  <tr>
    <td><img src=".github/readme/weapon-rotation.webp" width="380" alt="Coda and Tenet weapons on sale with their bonus"></td>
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

![Ducats against platinum for your prime parts](.github/readme/ducats.webp)

## LFG

Recruitment messages for the runs that need them. Write one on your phone and pick it up on
your PC with a four-digit code.

![The LFG form set to an Eidolon hunt, with roles, players needed and saved messages](.github/readme/lfg.webp)

## Melee Duplicate

In the Tools tab. Choose your melee weapon and it tells you the fewest mods that get it to 100%
critical chance, or as close as it can. That's what the Melee Duplicate arcane needs. You can add
your riven, other buffs and the rank of each mod, and switch between a 12x combo and heavy attacks.

![Choosing Kronen Prime and seeing the mods it needs with combo and with heavy attacks](.github/readme/melee-duplicate.webp)

## My orders (desktop app)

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

## Web or desktop

**On the web**, at [voidstonks.com](https://voidstonks.com), there's nothing to install and it
also works on your phone. An optional browser extension lets the scanner copy results to your
clipboard while the game has focus ([extension/](extension/README.md)).

**The desktop app** for Windows and Linux ([desktop/](desktop/README.md), builds on the
[releases page](https://github.com/edelaf01/voidstonks/releases)) has all of that and adds:

- Panels over the game: price and ducats under each reward, which relic to pick, the grade of the
  riven you're rolling, and what to hand over at the ducat kiosk.
- It can read the game's log file, so it knows which screen you're on and which relic you equipped.
- It finds the Warframe window by itself.
- Messages are copied to your clipboard while the game has focus, without the extension.
- An optional hotkey, Ctrl+Shift+S, to scan without leaving the game.
- Your warframe.market orders.
- A notice when there's a new version.

The first time you open it, it asks whether it can read the log, use the clipboard, draw over the
game and set the hotkey. You can change that later under Permissions.

For the panels to show up, run the game in Borderless on Windows, or under X11 or XWayland on
Linux.

![The desktop app with the inventory on the left and the fissures on the right](.github/readme/desktop.webp)

<img src=".github/readme/desktop-permissions.webp" width="380" alt="Desktop app permissions: game log, clipboard, labels over the game and scan hotkey">

The [About page](https://voidstonks.com/about/) has the full comparison.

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
