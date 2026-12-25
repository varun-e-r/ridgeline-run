# Ridgeline Run

An original 3D driving game that runs in the browser: six cars and 21 routes, 15 of them real roads in India.

**[Play it](https://varun-e-r.github.io/ridgeline-run/)** on a computer, phone or tablet. There is nothing to install.

![Driving near Kovalam, Kerala](docs/images/kovalam.jpg)

## What is in it

- **Real roads:** Kovalam, Munnar, Kochi, Ooty, Jaipur, New Delhi, Bengaluru and more, built from OpenStreetMap data.
- **Ways to play:** time trial against your own ghost, races, battle races, a police chase, a taxi mode, a career and a daily challenge.
- **With friends:** online rooms for up to six players, or two players on one screen, with eight kinds of race: race, battle, knockout, last car running, police pursuit, championship, time trial and driving together. Also challenge links with a QR code.
- **Easy to start:** a one-minute driving lesson, a line that shows where to brake, and as much or as little help as you like. Computer drivers can fill the empty places in an online room.
- **Weather and time of day:** rain, snow, storms, night driving and Indian festivals.
- **Four menu languages:** English, Malayalam, Tamil and Hindi.
- **Any device:** keyboard, touch, game controller or steering wheel. It can be installed as an app and played offline.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Commands

| Command            | What it does                                               |
| ------------------ | ---------------------------------------------------------- |
| `npm run dev`      | Starts the game for development; changes appear at once    |
| `npm run build`    | Makes the finished game in `dist/`                         |
| `npm run preview`  | Serves the finished game to try it                         |
| `npm run check`    | Runs the code checker, the format check and the unit tests |
| `npm run test:e2e` | Plays the game in Chrome and in Safari's engine            |
| `npm run format`   | Formats every file the same way                            |
| `npm run deploy`   | Publishes `main` to the live site                          |

The browser tests use your installed Chrome. Safari's engine needs one download first: `npx playwright install webkit`.

## Folders

```
├── index.html          The page: menus, buttons and dials
├── public/             Files served as they are
│   ├── assets/         Cars, people, sounds, pictures and route maps, with CREDITS.md
│   ├── manifest.webmanifest
│   └── sw.js           Offline play
├── src/
│   ├── main.js         Starts the game, joins the parts together, runs the main loop
│   ├── audio/          Engine sounds and all other sound
│   ├── core/           Saved settings
│   ├── gameplay/       Races, police, traffic, battles, career, replay
│   ├── graphics/       Smoke, sparks and picture effects
│   ├── online/         Rooms and play between computers
│   ├── people/         Drivers, crowds, pit crew and officers
│   ├── styles/         How the page looks
│   ├── track/          Routes, the road, railways and speed humps
│   ├── ui/             Start menu, map, languages, controllers, offline saving
│   ├── vehicles/       Car models, driving physics, damage and stickers
│   └── world/          Scenery, buildings, landmarks, sky and weather
├── scripts/            Publishing
├── tests/
│   ├── unit/           Fast checks of the rules and files
│   └── e2e/            Tests that play the game in a real browser
└── docs/               How it works
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts work together, and [CONTRIBUTING.md](CONTRIBUTING.md) how to make a change.

## Credits

Car models, recordings, pictures and map data come from other people under open licences. Every one is listed in [public/assets/CREDITS.md](public/assets/CREDITS.md). Map data © OpenStreetMap contributors.

Built with [Three.js](https://threejs.org), [PeerJS](https://peerjs.com) and [Vite](https://vite.dev).
