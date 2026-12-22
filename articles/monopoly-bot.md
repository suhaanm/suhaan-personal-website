---
title: "I always lose at Monopoly, so I trained a bot"
date: 2026-12-22
dek: In my own Monopoly-style game, my other bots now have one real hope of beating it: lucky dice.
doodle: /assets/writing/monopoly-bot/doodle.svg
tags: [projects, AI]
project: My Monopoly bot
built: December 2026
stack: [C++17, Python, MLX, NumPy, PPO, Gumbel tree search]
repo: suhaanm/freehold
site: https://suhaanmobhani.com/play/monopoly-bot
---
My Monopoly bot started out with no strategy at all. After about seven hours of practice on my laptop, it wins 79.9% of three-player games against two copies of the strongest scripted bot I wrote. An even share would be 33%. In games where the dice treat it at least evenly, it wins 98.7%.

The game it plays is a Monopoly-style one that I made, with its own board, street names, prices, rents and cards. You still buy streets, build houses, charge rent and try to bankrupt everyone else.

I wanted to see how far a small model could get by playing against itself. This kind of game is a hard test for that, because the dice decide a lot and the most interesting moves are the deals players make with each other. So I also needed a way to tell good play from good dice.

The result is a neural network with 389,000 parameters, and a fast C++ engine that runs the game. The same network plays every seat at tables of two, three or four, and it makes its own offers to the other players.

Here are four copies of the network playing each other. Sky has just landed on Kiln Street, where Rose has three houses, and the 1,015 rent takes Rose's forecast chance of winning from 41% to 79%.

![The board in round 26. The log reads “Sky rolls 2+1: Kiln Street, pays Rose 1,015 rent”. A panel gives each player's cash, deeds and chance of winning: Rose 79%, Sky 21%, Sun 1%, and Mint bankrupt at 0%.](/assets/writing/monopoly-bot/board.webp "Round 26 of a game between four copies of the network. The graph is the network's own forecast of who will win."){.shot .wide}

:::try
**Think you can beat it?**

Take on one, two or three copies of the bot, right here in your browser. If you win, you can put your name on the leaderboard.

[play my bot](/play/monopoly-bot)
:::

In this post I go over how the engine and the network work, how the bot prices a deal, how it was trained, and how much of its record is luck.

## An overview of how it works

The engine runs hundreds of games at once and stops each one when a player has a choice to make. The network reads the board from that player's seat and returns two things, a score for every legal move and a forecast of each player's chance of winning. Routine moves come straight from the scores. For deals, the engine lists candidates, the network forecasts the game after each one, and the bot offers the best. When games finish, the network learns from who won.

![The engine runs hundreds of games and passes each position to the network. The network returns a move and a forecast of who will win. The forecast is used to price deals, and the move and the deal go back to the engine. Who won is used to train the network.](/assets/writing/monopoly-bot/overview.svg)

Each of these steps gets its own section below.

## Turning the game into an engine

The board has 40 spaces, with 22 streets in eight districts, four transport lines and two utilities. Players buy the deeds they land on, and a deed that isn't bought goes to an auction where everyone bids once in secret and the winner pays the second-highest bid. Owning a whole district lets you build houses and hotels on it, and the last player who isn't bankrupt wins.

The prices and rents are calculated from a few constants. Prices grow steadily around the board, and rent is a fixed return on what the owner has invested, with the biggest jump at the third house. I checked it against an exact model of where tokens land, so that every district pays back in a similar time.

The rules are written in C++, and the engine always knows the exact odds of the next roll or card. Python hands it a batch of games, each one runs until it needs an outside decision, and the network answers all of them in a single pass. The exact odds are what make it possible to measure luck later on.

## Reading the board with a small network

The network is a transformer, the same kind of model behind chatbots, but tiny. It sees the game as 45 tokens, one for each space, one for each player and one for the game as a whole. They're always written from the point of view of the player deciding, which is how one network can play any seat at any table size.

Each answer is read from the token it's about. The score for building on Kiln Street comes from Kiln Street's token, and each player's chance of winning comes from that player's token. There are 123 routine actions in all, covering buying, bidding, building, mortgaging and leaving the Lockup, which is the game's jail.

The forecast is used almost everywhere. It guides training, prices every deal and measures luck. When four copies play each other, it's a little too cautious about whoever is leading, but at two and three players it's within 2 points in every range I checked, so a player given a 70% chance wins about 70% of the time.

## Pricing a deal

There are far too many possible trades to give each one its own action. Instead, the engine builds up to 48 candidates around districts, such as swaps that complete a district for both sides, or cash for the last deed one side needs. The network forecasts everyone's chances after each candidate, and the bot offers the one that helps it most, as long as the forecast says it costs the other player no more than 5 points. The other player signs if its own chances go up.

Round 14 of the same game shows why deals matter. Mint gave Sky the street called Sluice Gate in return for Hemp Row and 80 in cash. The swap completed a district for each of them, so both forecasts went up, and Rose and Sun paid for it without being part of the deal.

![Chance of winning before and after the swap. Mint goes from 36% to 43% and Sky from 17% to 26%. Rose goes from 13% to 7% and Sun from 35% to 24%.](/assets/writing/monopoly-bot/deal.svg "The network's forecasts just before and just after the deal, from media/selfplay.json in the repository.")

### Learning what the bots will sign

The strongest scripted bot, which I call the shark, signed only about a fifth of the network's offers. A player can make one offer a turn, so each refusal wastes a chance, and the forecast couldn't tell which offers the shark would take.

So I trained a second, much smaller model on 29,464 offers made to the scripted bots and the answers they gave. It never sees the bots' code. On offers held back from training, it predicts the answer correctly 99.3% of the time. When the bot knows it's facing a scripted player, it now weighs what a deal is worth by the chance of it being signed. Against two sharks, that raises signed deals from 1.7 to 2.6 a game.

## Training on a laptop

Training ran in three stages, all on the same laptop.

- **Self-play, 4.5 hours.** The network played 768 games at a time, mostly against itself, with some against older versions and scripted bots. It learned by PPO, a method that makes moves more likely when they lead to better results than expected. The only reward was winning.
- **Self-play with search, 1.75 hours.** Every routine move was chosen by a tree search that looks ahead through the possible rolls and cards, and the network was trained to copy what the search preferred.
- **Games against the bots, 0.9 hours.** The network was told which players were scripted and used the model of what they sign. This was the fifth attempt at this stage, after earlier ones made no clear gain or got worse at four players.

The search stage added nothing I could measure. Searching during play didn't help either. With 64 simulations a move, the searching version won 49.8% of two-player games against the same network without it, once luck was taken out. The final bot plays without search.

## How often it wins

I measured the final network on games it had never been tuned on, against the shark. Heads-up it wins 90% of games, at three players 79.9%, and at four players 58.0%.

![Win rate against sharks, next to an even share. Two players: 90% against 50%. Three players: 79.9% against 33%. Four players: 58.0% against 25%.](/assets/writing/monopoly-bot/winrates.svg "8,000 games each at three and four players and 1,000 at two, from results/sharks_stages.json and results/bots.json in the repository.")

Most of the gain after the first stage came from deals. Allowing offers that are slightly bad for the other player added 3 points at three players and 5 at four, and the model of what the bots sign added another 5 and 6. The last training stage added 1.5 points at three players and nothing at four.

![Win rate after each change, at three players and at four. Self-play: 69% and 46%. Search stage: 69% and 46%. Bolder offers: 73% and 52%. Knowing what bots sign: 78% and 58%. Games against bots: 79% and 58%.](/assets/writing/monopoly-bot/steps.svg "4,000 games a bar, from results/steps.json. This is a separate, smaller sample than the 8,000 games above, so its last bar is 79.4% where the full measurement is 79.9%.")

Part of its record comes from knowing who it's playing. When it isn't told which players are scripted, it wins 73.2% at three players and 51.2% at four.

My goal was to pass 80% at three players, and it finished a tenth of a point short. Another hour of training on three-player games got to 81.8%, but that version won only 44.6% of two-player games against the one before it, with luck taken out. That was past a limit I had set in advance, so it ships as a second network and the default stayed the same.

### Taking out the luck

Because the engine knows the exact odds, it can work out how lucky every roll and card was. Luck is the forecast after what happened, minus the average forecast over everything that could have happened, added up over the game.

In 1,000 three-player games against two sharks, the bot's luck came out even or better in 62% of them, and it won 98.7% of those. In the rest it won 45%. (That sample won 78.4% overall, which is within its margin of error of the 79.9% above.) Nearly all of its losses are games where the dice went clearly against it, so the room left to improve is in playing better from behind.

## What it learned to do

Nobody told the network how to play, so I looked at 500 four-player games between copies of it to see what it had worked out.

- **It skips one district.** It turns down Observatory Hill nine times in ten and lets it go to auction, yet it buys Crown Heights, which costs more, 96% of the time. Crown Heights takes two deeds to complete and Observatory Hill takes three.
- **It leaves jail early and stays late.** In the first ten rounds it gets out of the Lockup at once 93% of the time. From round 20 it does so about one time in ten, when the board is expensive to walk around and rent still comes in from inside.
- **It builds wide first.** First houses are 32% of everything it builds and hotels are 8%.

## Limits

- **It hasn't been tested against people.** Every result here is against scripted bots I wrote or copies of the network itself.
- **It still loses.** One in five three-player games against the sharks goes to one of them, and about two in five at four players.
- **It only knows this game.** The network is tied to my board and rules, so it can't play official Monopoly.

## Links

- [The code on GitHub](https://github.com/suhaanm/freehold), with the trained networks and every result, under the MIT licence.
- [A full game on video](https://github.com/suhaanm/freehold/blob/main/media/selfplay.mp4), the one shown above from start to finish.
- [Play against it](/play/monopoly-bot) in your browser.
- [Playing against it](https://github.com/suhaanm/freehold#quick-start) in the terminal, on a Mac with Apple silicon.
- [How the model works](https://github.com/suhaanm/freehold/blob/main/docs/model.md), in detail, and [the rules of the game](https://github.com/suhaanm/freehold/blob/main/docs/rules.md).
