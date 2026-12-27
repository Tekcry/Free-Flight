# Free Flight

A free-roam 3D flying game that runs in the browser. Fly a jet suit or a one-seat starfighter, or drive a V8 muscle car, from the ocean floor to the moon and four alien planets with no loading screens. Best with a controller; keyboard and mouse also work.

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
| Left stick | W A S D | Walk, jog and run. Suit flying: turn, climb and dive. Suit hovering: turn, move forward and back. In the ship: turns it only |
| Right stick | Mouse | Look and aim. Never steers |
| D-pad left | G | Call the suit. It flies to you in pieces and closes around you while you keep moving. Press again to take it off, at any time |
| RT | Shift | Thrust, in the suit. From the ground the ship lifts straight up first, then flies forward |
| LT | X | Air brake |
| RB | E or click | Fire |
| X | R | Change weapon |
| D-pad up | J | Call the ship, climb in, climb out |
| D-pad down | K | Call the car, climb in, climb out |
| A | Space | Jump. In the suit: rise, or hold on the ground to charge a launch |
| B | C | Crouch. Flying: drop, hold to land |
| L3 | B | Sprint on foot. Boost when flying |
| Y | F | Jets off and on |
| LB | Q | Barrel roll |
| R3 | Z / V | Shoulder, close, normal or far camera. In the ship and car: close, cockpit or driver's seat, normal or far. Hold to look ahead |
| D-pad right | T | Skip ahead to the next time of day |
| View / Menu | H / P | Hide display / pause |

### On foot and in the suit

You start as a man in ordinary clothes. He walks, jogs, runs, sprints, jumps, crouches and swims, and he can drive the car and fly the ship, but he cannot fly, fire or survive a long fall. Call the suit and its armour plates fly in from all sides, in no fixed order, and lock on within about two seconds. You can keep walking, running or jumping while it happens, and you can cancel it or take the suit off at any moment, even in flight: the jets cut and you fall as the man until you call it back. In the suit he is heavier on his feet, sprints at about 54 km/h, jumps about 2.5 m and has the jets and weapons. Call it while falling and it catches you in mid-air. The suit colour is in the pause menu.

### In the car

| Controller | Keyboard | Action |
|---|---|---|
| Left stick | A D | Steer |
| RT / LT | Shift / X | Accelerate / brake, then reverse |
| A | Space | Handbrake. Hold it in a turn to drift |
| B | C | Horn |

The gearbox is manual and the driver shifts for you. To change gear yourself, pause and set "Car gear changes" to You: RB (E) up, LB (Q) down. "Car driving aids" adds anti-lock brakes and traction control; it is off by default. Stopped, let go of LT and pull it again to reverse. Both triggers together while stopped locks the front brakes for a burnout.

The car is a simulation, stepped 600 times a second: 1735 kg on four sprung wheels with dampers and anti-roll bars, tyres with a slip curve that heat up, a V8 with a flywheel, clutch, five gears and a limited-slip live axle, brakes that glow and fade, and grip that depends on the ground. It dents, breaks lamps and glass, loses power and can be wrecked. Call another with D-pad down.

## Earth

Seven cities joined by motorways, and countryside between them. Buildings that stand on a street have shop fronts, lobbies or a front door, lit at night. Pavements carry traffic signals, benches, bins, hydrants, post boxes, bus stops and parked cars, all of which can be knocked over. About 230 small places are scattered over the land: homesteads with paddocks and crops, forest camps with lookout towers, desert outposts, snow huts, beach huts with jetties, and stilt huts in the jungle and marsh. A last pass at start-up removes anything that ended up in a carriageway or inside a wall.

The roads carry nine kinds of car, three vans, four lorries, two buses and flying cars, and the pavements eight kinds of walker. Three kinds of flying car cross the sky lanes. Nineteen kinds of land animal walk on jointed legs, and the sea holds ten kinds of creature. The city-world has twelve peoples of its own.

## Day and night

The sky turns once every 24 minutes. The time of day depends on where you are: east is later, so a long flight east or west crosses from day into night. Each planet turns at its own rate and has a day side and a night side. Clouds, their shadows, trees and grass follow one wind that wanders and gusts.

## Planets

Fly there, or use Travel in the pause menu.

- **Verdani** - rainforest with snakes, monkeys, frogs and parrots
- **Nymbra** - glowing fungus forests
- **Korrad** - volcanic desert
- **Omnara** - one city covering the whole planet

## Code

- `js/main.js` - start-up, game loop, menus and display
- `js/player.js` - flight, movement on foot and cameras
- `js/suit.js` - the man, his armour, the suit-up and all body animation
- `js/craft.js`, `js/cockpit.js` - the starfighter and its cockpit
- `js/carsim.js` - the car's physics and its driver
- `js/car.js`, `js/carbody.js`, `js/cabin.js`, `js/v8.js` - the car in the world, its body, its inside and its engine sound
- `js/planets.js`, `js/orb.js`, `js/wild.js`, `js/wilds.js`, `js/worlds.js` - the four planets and what lives there
- `js/synth.js`, `js/audio.js` - every engine, blast and impact sound, generated in the background at start-up, and the mixer
- `js/weapons.js`, `js/destruct.js` - weapons and damage
- `js/world.js`, `js/gen.js`, `js/city.js`, `js/flora.js`, `js/life.js`, `js/ships.js` - terrain, cities, plants, people, animals and boats
- `js/models.js` - the shapes of the road vehicles, the flying cars and the walkers
- `js/creatures.js` - the shapes of the animals, birds, sea life and the peoples of the other worlds
- `js/sky.js`, `js/water.js`, `js/fx.js`, `js/post.js` - sky and space, ocean, effects and final picture
- `lib/` - three.js r180 (MIT licence)
