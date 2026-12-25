# How the game works

Ridgeline Run is a static website. There is no server of its own: the browser downloads the files and does everything else.

## Starting up

`src/main.js` runs from top to bottom:

1. It reads the chosen route and builds the road (`track/track.js`). For a real route it first loads the map from `public/assets/routes/`.
2. It builds the scenery (`world/world.js`), then loads the car models (`vehicles/carAssets.js`).
3. It creates the car, races, traffic, police, sound and menus, and hands each part what it needs.
4. It starts the main loop.

Changing route reloads the page, so a route never has to be taken apart.

## The main loop

Physics runs in fixed steps, 60 a second. The picture is drawn as often as the screen allows, placing cars between the last two steps, so the car handles the same on a slow phone and a fast computer.

If drawing gets slow, the game lowers its own graphics quality.

## The main parts

| Part                    | Files                                                                              | Notes                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Driving physics         | `vehicles/car.js`                                                                  | Grip, gears, suspension, damage                                                                  |
| Races                   | `gameplay/race.js`                                                                 | Rivals, race rules, results                                                                      |
| Engine sound            | `audio/engine.js`                                                                  | Loops cut at exact revs and blended as the revs change                                           |
| Other sound             | `audio/audio.js`                                                                   | Tyres, weather, crashes, music                                                                   |
| Ghost and replay        | `gameplay/ghost.js`, `gameplay/replay.js`                                          | Your best lap, and the last race seen again                                                      |
| Progress                | `gameplay/progress.js`, `gameplay/career.js`                                       | Prices, credits, what you own, the career                                                        |
| Online play             | `online/net.js`, `online/online.js`                                                | Browser to browser with PeerJS. The host's browser runs the room                                 |
| Challenge links         | `gameplay/challenge.js`                                                            | A whole lap packed into a link                                                                   |
| Kinds of race           | `online/kinds.js`                                                                  | What can be driven with friends, and who came where. Shared by online play and split screen      |
| Two players             | `gameplay/duel.js`                                                                 | Split screen. Its `arena` lets the battle code see the two players as it sees any race           |
| Computer drivers online | `online/bots.js`                                                                   | Driven by the host's browser and sent out like any player                                        |
| Music                   | `audio/music.js`                                                                   | The tunes, written as notes, and the player that follows the race                                |
| Film moments            | `gameplay/cinema.js`                                                               | The grid, the podium                                                                             |
| Driving help            | `gameplay/assist.js`, `gameplay/lesson.js`, `world/driveLine.js`, `ui/coDriver.js` | Safe speeds, bends, the line on the road, the lesson                                             |
| Phone controls          | `index.html`, `ui/touch.js`, `styles/touch.css`                                    | Pedals, steering pad and buttons. All sizes follow `--s`                                         |
| Start menu              | `index.html`, `ui/menu.js`, `styles/menu.css`                                      | Five tabs, each split into short groups with `data-part`. Every group must fit without scrolling |
| Offline play            | `public/sw.js`, `ui/offline.js`                                                    | The build writes the list of files into `sw.js`                                                  |

## Data from other people

Rooms and challenge links carry data written by someone else, so nothing in them is trusted. `online/net.js` and `gameplay/challenge.js` check every value and refuse what does not fit, and names are only ever shown as text.

## Adding a route

1. Add an entry to `ROUTES` in `track/track.js`, at the end: saved data uses the route's position in the list.
2. Add its price to `ROUTE_PRICE` in `gameplay/progress.js`.
3. For a real road, add its map to `public/assets/routes/`, naming its source.
4. Run `npm test`, which checks that these agree.
