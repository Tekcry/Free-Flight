# Free Flight

A free-roam 3D flying game that runs in the browser. Fly a jet suit or a one-seat starfighter from the ocean floor to the moon with no loading screens. Best with a controller; keyboard and mouse also work.

## Play

Open the GitHub Pages site for this repository. To run it locally, serve the folder and open it in a browser:

```
python3 -m http.server 8000
```

Then go to http://localhost:8000. Opening `index.html` directly from disk will not work, because browsers block modules on file addresses.

There is no build step. `index.html` is at the root, so Pages can serve the `main` branch as it is.

## Controls

| Controller | Keyboard | Action |
|---|---|---|
| Left stick | W A S D | Run. Flying: turn, climb and dive. Hovering: turn, move forward and back |
| Right stick | Mouse | Look and aim |
| RT | Shift | Thrust |
| LT | X | Air brake |
| RB | E or click | Fire |
| X | R | Change weapon |
| D-pad up | J | Call the ship, climb in, climb out |
| A | Space | Jump or rise. Hold on the ground to charge a launch |
| B | C | Drop. Hold to land |
| L3 | B | Boost, or sprint on foot |
| Y | F | Jets off and on |
| LB | Q | Barrel roll |
| R3 | Z / V | Shoulder, close, normal or far camera. In the ship: chase, cockpit, far or wide. Hold to look ahead |
| D-pad left / right | G / T | Suit colours / time of day |
| View / Menu | H / P | Hide display / pause |

## Code

- `js/main.js` - start-up, game loop, menus and display
- `js/player.js` - flight, running and cameras
- `js/craft.js`, `js/cockpit.js` - the starfighter and its cockpit
- `js/weapons.js`, `js/destruct.js` - weapons and damage
- `js/world.js`, `js/gen.js`, `js/city.js`, `js/flora.js`, `js/life.js`, `js/ships.js` - terrain, cities, plants, people, animals and boats
- `js/sky.js`, `js/water.js`, `js/fx.js`, `js/post.js` - sky and space, ocean, effects and final picture
- `lib/` - three.js r180 (MIT licence)
