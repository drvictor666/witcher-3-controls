# Training Yard

Practice for The Witcher 3 with an Xbox controller. It helps your hands relearn the buttons, mostly for fights: which button does what, and when to counter, dodge or roll.

## Opening it

1. Connect the controller (see below).
2. Double-click `index.html` in this folder. It opens in your web browser.
3. Use **Google Chrome**. If the page opens in another browser, right-click `index.html` and choose Open With, then Google Chrome.
4. Press any button on the controller. Chrome only notices a controller once you press a button while the page is open.

There is nothing to install and you don't need the internet.

The first time, it asks how you cast signs:

- **Wheel**: hold LB, pick a sign with a stick, let go, then RT casts it. This is the game's default.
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
- **Reactions.** 20 attacks from one enemy at a time, and you answer each one. Light swings: tap LT just before the hit to counter. Heavy swings: dodge with B. Charges: roll with A. After each attack a bar shows whether you were early or late. Choose which kinds of attack to practise. The attacks get quicker as you get them right. Heavy swings can be set to Off, Dodge, or **Sidestep and strike**: dodge sideways past each heavy swing, then hit its open side within a second.
- **Signs.** Casting the right sign in a fight, 15 at a time, in three stages:
  - **Flicks**: a sign's name appears; cast it as fast as you can. At first the wheel shows where it is; that stops once you pick it quickly three times in a row.
  - **Read the fight**: no name this time. An enemy walks in and you choose the sign: Aard for a raised shield, Yrden for a wraith, Igni for drowners, Quen for an axe you can't parry, Axii for a lone fighter. Cast it before it attacks.
  - **Under pressure**: the same, while another enemy keeps attacking you, so you counter or dodge as you choose.
- **Sparring.** Full fights, eight levels. Each level teaches one thing, such as countering, dodging an axe, or using Yrden on a wraith.
- **Progress.** Your numbers: how often you get each action right and how fast, which buttons you mix up, how each sign goes in Signs, your counter timing, and your best fight on each level.
- **Settings.** Sign casting, time while the wheel is open, Remastered disengage, fight speed, attack cues, counter window, rumble, sound, and remapping buttons.

## The sign wheel

Hold LB and the wheel opens, laid out as in the game: Igni at the top, Axii and Aard on the right, Quen and Yrden on the left; underneath, bombs at half past four, the crossbow at six, and an empty slot at half past seven. The yard goes dark and time slows down.

- Point either stick at a slot. It stays picked when you let the stick go back.
- Let go of LB, or press A, to choose it. B closes the wheel and changes nothing.
- On the bomb slot, the D-pad left and right switch between Samum (blinds and stuns) and Northern Wind (freezes).
- A sign you choose is the one RT casts. An item you choose is the one RB uses.

In Settings, **Time while the wheel is open** is Slowed (the game since patch 4.04) or Paused (the game before it).

## The sidestep

B is a short hop, not a roll. Push the stick sideways as you press B and you skip past a heavy swing while still facing the enemy; that leaves its side open for a moment, and a fast or strong attack there does more damage and staggers it. Dodging straight back is safe too, but leaves you too far away to hit. A is the roll, for getting out of the way of a charge.

## A 10 to 15 minute routine

1. **Button check**, 1 minute. Press everything once.
2. **Call-outs**, two sets, about 4 minutes. Core combat first, then Signs or Sequences.
3. **Reactions**, two rounds, about 3 minutes, with all three kinds of attack on.
4. **Signs**, one stage, about 2 minutes. Flicks first; Read the fight once Flicks feels easy.
5. **Sparring**, about 5 minutes. Play the first level you haven't won yet.

Then play the game.

When Reactions feels easy, go to Settings, Attack cues and step down from Full to Subtle, then None. None shows only the enemy's body, which is closest to the real game. While you are learning you can also slow fights down with Fight speed. Put it back to 100% before you trust your timing.

## Moving it to your gaming PC

Copy the **whole folder**, not just `index.html`. The page needs the `css`, `js` and `vendor` folders next to it. A USB stick or a cloud drive is fine. On the PC, double-click `index.html` and open it in Chrome.

Your progress does not come with it (see below).

## Playing on a Steam Deck

The trainer is online at **https://drvictor666.github.io/witcher-3-controls/**. On a Steam Deck you can give it its own entry in Game Mode, through Google Chrome. The Deck's own buttons work like an Xbox controller. These steps have been tried on a Deck.

Once, in Desktop Mode (hold the power button, then Switch to Desktop):

1. Open **Discover** and install **Google Chrome**.
2. Let Chrome see controllers. Chrome on the Deck runs in a sandbox that hides them, so the trainer would only ever say "No controller". Open **Konsole** (application menu, System) and run:
   ```
   flatpak --user override --filesystem=/run/udev:ro com.google.Chrome
   ```
   This only lets Chrome read the list of connected devices. To check it took, run `flatpak override --user --show com.google.Chrome`; the answer should include `filesystems=/run/udev:ro`.
3. Open Chrome, go to Settings, then System, and turn off **Continue running background apps when Google Chrome is closed**. Otherwise a Chrome left running in the background keeps its old permissions. Close Chrome, then run `flatpak kill com.google.Chrome` in Konsole to be sure it has stopped (an error just means it already had).
4. Open **Steam**, then Games, then **Add a Non-Steam Game to My Library**. Tick Google Chrome and choose Add Selected Programs.
5. In the Steam library, right-click Google Chrome and choose **Properties**.
   - Change the name to `Training Yard`.
   - In **Launch Options**, keep what is there and add this at the end, after a space:
     `--kiosk "https://drvictor666.github.io/witcher-3-controls/"`
6. Go back to Game Mode with the Return to Gaming Mode icon on the desktop.
7. Open Training Yard, press the Steam button, open **Controller settings**, and choose the **Gamepad with Mouse Trackpad** template. Other templates can stop Chrome from seeing the Deck's controls.

From then on, open **Library, Non-Steam, Training Yard**. It opens full screen with no browser bar. To leave, press the Steam button and choose Exit game.

If it still says "No controller", check step 2's answer again, and make sure Chrome was fully closed after step 3.

It needs an internet connection when you start it. Progress on the Deck is kept separately from your PC.

### Artwork for the Deck entry

The `steam-deck` folder holds pictures for the library: a cover, a wide banner, a header, a logo and an icon. Set them in Desktop Mode; changes made in Game Mode can be lost after a restart.

1. Download them. In Konsole run:
   ```
   mkdir -p ~/Pictures/training-yard && cd ~/Pictures/training-yard && for f in cover wide hero logo icon; do curl -LO https://drvictor666.github.io/witcher-3-controls/steam-deck/$f.png; done
   ```
2. Open Steam and go to the Library. Right-click Training Yard, choose **Manage**, then **Set custom artwork**, and pick `cover.png`.
3. Open Training Yard's page. Right-click the empty banner at the top and choose **Set Custom Background**: pick `hero.png`. Right-click it again, choose **Set Custom Logo** and pick `logo.png`.
4. Right-click Training Yard, choose **Properties**, click the empty square next to the name, and pick `icon.png`.
5. If Training Yard shows up with a wide picture somewhere, such as Recent Games, right-click it there, choose **Manage**, then **Set custom artwork**, and pick `wide.png`.

Then go back to Game Mode.

## What is only approximate

Most of the button layout comes from CD Projekt Red's own Xbox manual. A few things could not be checked:

- **The wheel's buttons.** Where each slot sits was checked against screenshots of the game. Which stick moves the highlight, whether letting go of LB chooses, which button switches bombs, and whether RT works while the wheel is open could not be checked. Here both sticks work, LB and A both choose, the D-pad switches bombs, and RT does nothing while the wheel is open.
- **The sidestep.** That B is a short hop that keeps you facing the enemy comes from player guides, not the manual. The open side after a sidestep, and its extra damage, are this yard's way of teaching it.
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
