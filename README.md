# Training Yard

Practice for The Witcher 3 with an Xbox controller. It helps your hands relearn the buttons, mostly for fights: which button does what, and when to counter, dodge or roll.

## Opening it

1. Connect the controller (see below).
2. Double-click `index.html` in this folder. It opens in your web browser.
3. Use **Google Chrome**. If the page opens in another browser, right-click `index.html` and choose Open With, then Google Chrome.
4. Press any button on the controller. Chrome only notices a controller once you press a button while the page is open.

There is nothing to install and you don't need the internet.

The first time, it asks how you cast signs:

- **Wheel**: hold LB, pick a sign, then RT casts it. This is the game's default.
- **Quick**: hold RT and press a button. Choose this only if you turned on Quick Sign Casting in the game's options.

Not sure? Choose Wheel. You can change it later in Settings.

## Connecting the controller

**On a Mac**, pair it by Bluetooth:

1. Turn the controller on.
2. Hold the small pair button on its top edge until the Xbox light blinks quickly.
3. Open System Settings, then Bluetooth, and click Connect next to the controller.

A USB cable on its own is often not enough on a Mac, so pair by Bluetooth even if the cable is plugged in.

**On Windows**, a USB cable, Bluetooth or the Xbox wireless adapter all work.

If **Steam** is running, it may hold on to the controller so the page can't see it. Close Steam, or turn off its desktop controller layout.

If nothing happens after a few seconds, the page shows these tips too.

## What each part is for

The home screen lists them in a good order, and suggests a next step based on your mistakes.

- **Button check.** A big controller on screen. Press anything and it says what that does in the game, including holds and button combinations. No score. Use it as a cheat sheet.
- **Call-outs.** An action appears, you press its button. 30 in a set, about 2 minutes. Sets: Core combat, Signs, Tools, Everything, and Sequences (short combinations). The button is shown at first and fades out as you get it right. It asks more often about the ones you get wrong.
- **Reactions.** 20 attacks from one enemy at a time, and you answer each one. Light swings: tap LT just before the hit to counter. Heavy swings: dodge with B. Charges: roll with A. After each attack a bar shows whether you were early or late. Choose which kinds of attack to practise. The attacks get quicker as you get them right.
- **Sparring.** Full fights, eight levels. Each level teaches one thing, such as countering, dodging an axe, or using Yrden on a wraith.
- **Progress.** Your numbers: how often you get each action right and how fast, which buttons you mix up, your counter timing, and your best fight on each level.
- **Settings.** Sign casting, Remastered disengage, fight speed, attack cues, counter window, rumble, sound, and remapping buttons.

## A 10 to 15 minute routine

1. **Button check**, 1 minute. Press everything once.
2. **Call-outs**, two sets, about 4 minutes. Core combat first, then Signs or Sequences.
3. **Reactions**, two rounds, about 3 minutes, with all three kinds of attack on.
4. **Sparring**, about 5 minutes. Play the first level you haven't won yet.

Then play the game.

When Reactions feels easy, go to Settings, Attack cues and step down from Full to Subtle, then None. None shows only the enemy's body, which is closest to the real game. While you are learning you can also slow fights down with Fight speed. Put it back to 100% before you trust your timing.

## Moving it to your gaming PC

Copy the **whole folder**, not just `index.html`. The page needs the `css`, `js` and `vendor` folders next to it. A USB stick or a cloud drive is fine. On the PC, double-click `index.html` and open it in Chrome.

Your progress does not come with it (see below).

## Playing on a Steam Deck

The trainer is online at **https://drvictor666.github.io/witcher-3-controls/**. On a Steam Deck you can give it its own entry in Game Mode, through Google Chrome. The Deck's own buttons work like an Xbox controller. These steps have not been tried on a Deck yet, so tell us if one is wrong.

Once, in Desktop Mode (hold the power button, then Switch to Desktop):

1. Open **Discover** and install **Google Chrome**.
2. Open **Steam**, then Games, then **Add a Non-Steam Game to My Library**. Tick Google Chrome and choose Add Selected Programs.
3. In the Steam library, right-click Google Chrome and choose **Properties**.
   - Change the name to `Training Yard`.
   - In **Launch Options**, keep what is there and add this at the end, after a space:
     `--kiosk "https://drvictor666.github.io/witcher-3-controls/"`
4. Go back to Game Mode with the Return to Gaming Mode icon on the desktop.

From then on, open **Library, Non-Steam, Training Yard**. It opens full screen with no browser bar. To leave, press the Steam button and choose Exit game.

If the buttons act like a mouse or keyboard instead of a controller, press the Steam button, open **Controller settings** for Training Yard, and choose the **Gamepad** layout.

It needs an internet connection when you start it. Progress on the Deck is kept separately from your PC.

## What is only approximate

Most of the button layout comes from CD Projekt Red's own Xbox manual. A few things could not be checked:

- **Where each sign sits on the LB wheel.** Here they go Aard, Yrden, Igni, Quen, Axii, clockwise from the top. The game may differ.
- **The counter window.** A tap of LT counts as a counter up to 0.40 seconds before the hit. That number comes from one modder who measured it in the original game. You can change it in Settings, Counter window.
- **The Quick Sign Casting buttons.** Holding RT and pressing a button to cast is confirmed. Which button gives which sign (A Aard, Y Yrden, LT Igni, B Quen, X Axii) comes from a 2023 Steam guide. If one is different in your game, change it in Settings, Remap buttons.

The yard is also kinder than the game in one way: stamina refills in 3.5 seconds, so you can practise signs more often.

## Your progress

Progress is saved in this browser on this computer only. Another browser, another computer or a private window starts from nothing. Clearing Chrome's browsing data can delete it.

To start over on purpose, go to Progress, then Reset progress.

## If something goes wrong

- **"Press any button" stays on screen.** Make sure the controller is on and its light is steady, not blinking. Press a button while the page is in front. On a Mac, pair by Bluetooth. Close Steam. Make sure you are in Chrome. Then reload the page (Cmd+R on a Mac, Ctrl+R on Windows).
- **Buttons do the wrong thing.** Some controllers list their buttons in an unusual order, and the page says so. Open Button check to see what each button does, and fix any that are wrong in Settings, Remap buttons.
- **"Controller not responding".** The controller went to sleep or lost its connection. Press any button on it, and check its battery.
- **The fight stopped by itself.** The page pauses when you switch tabs, minimise Chrome, or cover it with another window. Press Menu, or choose Go on, to carry on.
- **No sound.** Click the page once or press a key; browsers keep pages silent until then. Check Settings, Sound.
- **Rolls turn into sprints.** Raise Settings, Tap or hold.
- **The page is blank or looks broken.** Check that the whole folder was copied, with `css`, `js` and `vendor` next to `index.html`, and that you are using Chrome.

## For developers

Run the tests with Node 18 or newer: `node --test test/*.test.js`

## About

An unofficial fan project, not affiliated with or endorsed by CD Projekt Red. It uses no material from the game: the yard, figures, sounds and sign symbols are drawn in code. The Witcher is a trademark of CD Projekt S.A.

Bundled: [three.js](https://threejs.org) r160 (MIT, `vendor/three.LICENSE`), Grenze Gotisch and Alegreya Sans fonts (SIL Open Font License, `vendor/fonts/*.LICENSE`).
