# DRIVER v3 — rebuild plan (2026-12-08)

Old version = git tag `driver-v2-old`.

## What was wrong
- Fake physics: the car was glued to the slope at a fixed speed, ramps gave a scripted kick,
  falling ignored momentum. Hills didn't slow you, drops didn't speed you up.
- One flat neon line on an empty background, the same 6 obstacles on repeat.
- Tiny car in a narrow phone column, even on a wide monitor.

## Physics (new)
- Rigid body car (mass, inertia), 2 raycast spring/damper wheels, hard bump stops,
  body collision points (bumpers, belly, roof). 8 substeps per 60 Hz step.
- Gravity works along slopes: uphill slows, downhill speeds up, ramps throw you by momentum.
- Hold = gas (wheelie torque on the ground) / backflip in the air. Release in air = rotation dampens (freeze).
- NEW second input (optional): left third of screen / Left arrow / A = brake on the ground, frontflip in the air.
- Crash = roof touches the ground, or lying on your back. Rough landings bounce on the bumpers.
- Loops are real: too slow and you fall off the top.

## World: 6 zones, ~600 m each, own sky/scenery/weather/surface/obstacles
| Zone | Surface | Signature obstacles |
|---|---|---|
| Neon Circuit (theme colours) | asphalt + boost pads | boost-ramp gaps, loops, rollers, tabletop |
| Scrapyard | dirt | knockable crate walls, tire bounce mounds, seesaw plank, hydraulic crusher |
| Dune Canyon | sand (drag) | sagging rope bridge (verlet), cliff drop-offs, mesa gaps, giant dunes |
| Glacier | snow + ice (low grip) | ice cave with ceiling + shaking icicles, ice ramp gaps |
| Magma Works | basalt | lava pits, geyser launch over wide lava, crumbling slabs |
| Sky Isles | low gravity | floating islands, bounce pads, updraft columns |

Shared: ramp gaps, kickers, whoops, drops, step-downs. Every obstacle has random size/angle/count,
no kind repeats within the last 3, difficulty rises each zone cycle.

## My additions
- Zone gates with the zone name + toast, palette crossfade between zones.
- Nitro orbs (speed burst + flame trail).
- Trick system: backflip / frontflip / double, BIG AIR, PERFECT landing, WHEELIE, loop, DODGED.
- Camera that zooms out with speed and height, look-ahead, landing shake.
- Visible suspension, wheel spin on ice, dust/snow/sparks per surface.
- Full-width stage on desktop (menus stay a centred column).

# DRIVER v4 — 3D, replay, workshop (2026-12-22)
The physics did not change. js/three/ is a second pair of eyes on the same world; without WebGL (or with `?2d`) the old drawing still runs.

**Idea:** a stunt show filmed by a real camera crew. During the run the camera stands beside the track; after it the crew shows your best stunt from three cranes.

## Workshop (track editor)
- Reference: the elevation profile of a cycling stage. The whole track is ONE line at the bottom of the screen, drawn from the real generated geometry. No list of boxes.
- Skeleton: 3D track fills the screen, profile line under it, tools of the selected piece on the line itself, parts shelf at the very bottom.
- Signature object: the profile line. Tap a stretch = the camera flies there. Colours = the surface of each zone.
- Forms: primary action (Drive) = start flag button at the end of the line; parts = their own side profile, not an icon; size = slider that visibly grows the profile; zones = six colour tabs named like in the game; delete/reroll/move = small round tools above the stretch.
- Colours come from the zones; type stays Unbounded + Outfit like the rest of the game.
- Share link holds the whole track (5 characters per piece) and the time to beat. No server.
