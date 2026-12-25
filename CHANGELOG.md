# Changelog

## 1.1.1 – 2026-12-25

- The front wheels no longer sink into the road when the start is on a hill.
- The road stays level over railway crossings; cars used to drop almost half a metre into it.
- The rails lie flush in the road at crossings instead of floating above it.
- Each wheel follows the road by itself, over dips, crests and speed humps, and in replays.

## 1.1.0 – 2026-12-25

- New start menu: five tabs with short groups instead of one long list. Nothing scrolls sideways, and the start button is always on the screen.
- The car can be seen beside the menu on wide screens.
- While the game is being made, credits are at the maximum and every car and route is open (`FREE_PLAY` in `src/gameplay/progress.js`).

## 1.0.2 – 2026-12-22

- Replays of online races show every car on its own path, also when a player left before the end.

## 1.0.1 – 2026-12-22

- Starts faster: the sky and ground pictures are 11 MB smaller and look the same.
- The page only runs its own code, and refuses harmful challenge links and floods of messages in online rooms.
- Says what happened if a device stops the graphics, and offers to open the game again.
- Menu headings are easier to tap on phones and tablets.

## 1.0.0 – 2026-12-22

- Sorted the code into folders and split self-contained parts out of `main.js`.
- Added unit tests, browser tests, code checks, documentation and a publishing script.
- Gave every car its own engine sound, cut from real recordings.
- Added New Delhi and Bengaluru, bringing the game to 21 routes.
