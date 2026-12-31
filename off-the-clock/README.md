# Off the Clock

An original open-world browser game with retro low-poly graphics and touch
controls. Ben Raque has the day off and a whole state to spend it in. There are
no missions and no story.

- **Lanter**: the biggest city, with towers, a park and a huge airport
- **Harp City**: neon, innuendo, clubs, motels, a casino and hustlers with a line for everyone
- **Stepplerton**: the most average city there is
- **Middel Town**: the tourist trap in the middle, on a lake with a pier
- **Old York**: run-down suburbs
- **Blackwash**: a port full of gangs. The floating houses are "The Basin"

Highways and four shore roads join them, with hills, farms and a mountain in
between.

It is separate from the Parkway 3DS engine in the rest of this repository and
shares no code with it.

## Play

Open `index.html` in a browser. There is no build step and no server.

| | Touch | Keyboard | Gamepad |
| --- | --- | --- | --- |
| Move / steer | Left thumb | WASD | Left stick |
| Look | Drag the right side | Mouse | Right stick |
| Attack | HIT / FIRE | Click | RT |
| Gas / brake | Pedals | W / S | RT / LT |
| Run | RUN | Shift | X |
| Jump / drift | JUMP / DRIFT | Space | A |
| Hotwire | SPARK | Space | A |
| Get in or out | GET IN / EXIT | F | Y |
| Weapon | Tap its name | Q | RB |
| Reload | Automatic | R | D-pad left |
| Horn, radio | Buttons | H, R | L3, D-pad left |
| Map and settings | Pause | Esc | Start |

The red roadster by the lake in Middel Town is Ben's. Any other car has to be hotwired the
first time: hit SPARK while the needle is on green.

Pelican Marts and diners are open all hours: walk in, then buy with the same
button that gets you into cars. With a gun in hand the till offers something
else. Food carts and vending machines sell snacks, and cash machines break if
you hit them enough.

Clubs in Harp City take a cover charge: Ben comes out healed, three hours later.
Gangs in Blackwash start fights if you stand too close, and nobody there is
quick to call the police.

To lose the police, get out of sight. They search where they last saw you, then
give up.

## Files

- `js/core.js`: maths, mesh builder, textures, materials
- `js/world.js`: the state: land, roads, six towns, colliders. It is laid out on a straight plan and bent into shape as it is built: `W.xs`, `W.zs` and `W.edges` are on the plan, everything else is in the world, and `W.bend`, `W.back` and `W.settle` go between them
- `js/models.js`: people, vehicles, weapons, props
- `js/anim.js`: character animation, inverse kinematics, car doors
- `js/game.js`: rendering, physics, crowds, traffic, police, combat
- `js/shops.js`: stores, diners, carts, clerks, robberies, cash machines
- `js/locals.js`: how each town dresses, gangs, clubs, the jet at Lanter
- `js/gore.js`: blood, wounds, severed limbs (switch off under Pause)
- `js/audio.js`: synthesised effects and radio
- `js/ui.js`: input, HUD, maps, menus
- `js/three.min.js`: three.js r128 (MIT)
