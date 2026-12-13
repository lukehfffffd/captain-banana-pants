# Captain Cavendish: notes for later

- **Kaiju mode: WyZilla.** An original kaiju, designed later, with its own silhouette and palette. Walks, leaps and climbs rather than flies. Size growth is an upgrade.
- **Ant-cloud pedestrians (for Kaiju mode).** Thousands of GPU-instanced pedestrians run as a flow field on the street grid, with no per-person physics. They scatter away from the player and from impacts, and debris parts the crowd. Keep the simulation on the GPU or in a worker so CPU cost stays near zero.
- **Banana first.** Kaiju mode is a separate game feel (walk, stomp, climb), built after the hero game is solid.
- **More heroes:** pick from the menu.
- **Cars and buses** on non-tram streets.
- **Bridges** become destructible structures.

## v3 follow-ups
- Laneways: add overhead festoon lights, cafe awnings, maybe a walk-the-lanes mode.
- Office plans beyond 'core' still sparse: add partition runs and lift lobbies per plan.
- Laser/heat vision: sweep a cut line through a whole level (probabilistic pancake already supports it).
- Shadows don't follow buckling (depth material is unpatched); fine while it stays subtle.

## v4.2–4.6 (articulated collapse) — state for next session
- Tipping sections become chains of 5–7-floor rigid bodies (Block mode 'body'), joined by 4 corner spring ties (City.joints, stepBodies, substeps of about 7 ms). Ties snap individually; `slack` grows as floors pancake.
- Contacts in Block.bodyContacts: one probe per cell (lowest corner) vs ground, standing cells and other bodies. Fast or overloaded contacts crush. Neighbouring buildings hold 30% more often than the building's own stub.
- Pancake-while-tumbling: while a segment bears on something, its low-end floors crush at 0.55→1 floors/s. Cells also flake off (3.5% per second plus spin and impact terms).
- evaluate(): tall stacks (>8 floors above) often turn 'tip' into a leaning 'crush'. A drop switches to body at 30° tilt.
- Plates (frag.js) capped at 8 m/s up and 20 m/s horizontal; bodies capped at 4 m/s up.
- Open: "extraordinary arcs" not reproduced in stepped tests (max body vy 2 m/s, plates were up to 47 m/s before caps). If they persist, log the source in live play: hero blast vs plates vs bodies.
- Tuning knobs: the pancake rate (`this.pk`), the flake rate (`this.flake`), the tall-stack crush chance in evaluate, and the 30% toughness in bodyContacts.
- v4.7: whiplash root cause was a drop (pancake) block accumulating uncapped spin (~10 rad/s) from contact torque, then converting to a chain (top segment 1200 m/s). Now: per-body spin cap `wcap = min(1.5, 2.2*sqrt(g/size))` in all modes; chains inherit capped spin; energy clamp |v| ≤ sqrt(2g(y0-y)+16); ties critically damped plus relative-spin damping; full gravity for bodies.
- v4.8: every collapse starts as a pancake ('drop'). Former 'tip' decisions strip the weak side's columns and give the drop block a lean (`axis*0.16`). It becomes a body chain only past 30° tilt (`toBody` at up.y < 0.87). Pure pancakes roughly ×2: lean only if ecc > 0.12, lean k = 0.05 + ecc×0.4 (max 0.2), contact-torque factor 0.1.
- v4.9 (current, artifact version 1796995311-3ab0): neighbour toughness 1.15 (from 1.3); a neighbour cell is crushed by debris with probability 0.85; in drop mode, static neighbour cells are crushed with probability 0.85. User signed off on the collapse physics ("chunking breaking falling is spot on").

## Next session
- Characters etc. (user's plan for tomorrow): ant-cloud pedestrians, kaiju mode (WyZilla), hero polish.
- Still open: verify live play for laser cut, furniture tints, plate arcs (capped), domino rate.
- Test harness: scratchpad step.js steps city.update(0.05) in-page (the container renders at ~2.5 fps). Scenarios: t10 (lopsided topple), t12 (pancake), t18 (ground pound). Serve with `python3 -m http.server 8765` from /home/user/cavendish.
- The artifact holds every game file plus notes.md; to restore, download the artifact files (slug f5a776ef-3b10-451c-b758-6ec10ea7f75b).

## v5 (optimisation pass)
- Ground: coarse 15 m grid (30 m and wider rings past 1400 m) plus a camera-following 7.5 m patch (600 m square, snapped to 15 m). The coarse ground drops 14 m under the patch (HOLE define, uniform uHole). The shader uses world position (`gwp`) so the patch can move. Ground triangles fell from 520k to about 150k; whole-frame triangles from 882k to 507k; SwiftShader frame rate up about 45%.
- Collapse path: removed a duplicate rebuildDetail (about 23 ms hitch) in both the crush and tip branches; evaluate() reuses its BFS buffers instead of allocating per call.
- Remaining hot spots: buildDetail itself (~20 ms per rebuild), evaluate (~8 ms) on large buildings. Candidates: rebuild only changed instance ranges; run evaluate over several frames.

## Fix list (from playtest, 11 Dec)
1. Buildings damaged only by other buildings shouldn't turn see-through. DONE in v5.1: detail panels use `panelFake` (FAKEIN define: opaque, painted rooms like the shell) until the hero damages that building (`city.heroActing` → `reveal(b)`).
2. Pancake: a dust layer at the crush line, no visible gap between falling and standing floors, and a more gradual ramp from separate bangs to continuous flow. DONE in v5.1: `Block.dropFx` emits a dust band each frame (fx.band, 14 per frame); hold = 0.24·e^(−beats/7), resist = 0.2 + 0.8·e^(−beats/9), speed cap ramps smoothly.
3. Pancake loses horizontal stability: the sideways ripple/sway had faded. DONE in v5.1: the buckle persists through each floor's pause, and the shader adds a slow sway wave up the section (direction and amplitude animated in dropFx).
- v5.2: laser heat vision cuts in data only (`b.cutC`/`b.cutW` masks, read through colsOf/wallOf in vsup/supportOf). It cuts columns and walls along the beam, 8–20 m deep, in a thin slice (r 0.55, ry 0.3). No mesh change, no detail switch; `applyCuts` removes the cut parts for real when evaluate finds a failure. The scar is fx.scarLine (additive billboard pool of 1500, cools over ~20 s). evaluate no longer needs b.detail. Pancakes end with fx.endCloud (14–40 big slow puffs at the base).
- v5.3: topple about +15%: severe tip when ecc > 0.4; creak tip when ecc > 0.18, chance 0.46 + 1.38·ecc; tall-stack crush chance capped at 0.72 ((above−5)/14); contact torque 0.115; initial lean 0.1 (slow start).
- v5.4: topple +5% over v5.2 instead (v5.3's +15% felt wrong): severe tip when ecc > 0.43; creak tip when ecc > 0.193, chance 0.42 + 1.26·ecc; tall-stack crush cap 0.81 ((above−5)/12.7); torque 0.105; initial lean 0.14.
- v5.5: A/D strafing swapped (camR points to the camera's left). Laser scar points are larger (0.55), sit 0.4 m toward the viewer, are brighter, and are tagged with their building; applyCuts → fx.clearScars(b) removes them when the building fails.
- v5.6: end cloud via Block.maybeCloud: about 1 s before the end (estimated from the crush rate, or from distance and speed); also fires for chains born from a pancake (fromDrop); at most one per building per 6 s. Floor beats now add up crushed cells until half a floor's worth is gone (floorAcc), so the bang rhythm no longer depends on frame rate. Dominoes about +5%: neighbour toughness 1.1, crush chance 0.89.
- v5.7: floor pause 0.14 s (was 0.24), with e^(−beats/7) decay; thud and shake while the pause exceeds 0.03 s.
- v5.8: no bounce between buildings. A falling piece that hits a standing building sticks: sideways slide is soaked up, upward rebound is removed, gravity keeps pulling it down. The momentum it loses (rebound included) becomes a sideways shove on the building it hit. The shove builds while debris keeps leaning on it, shifts the load of every floor below the hit, and can tip it.
- v5.9: floor pause 0.1 s, and none at all while a section is toppling (tip-spawned or already spinning). Slow-blinking red warning lights on the top-roof corners of most towers over 130 m; they go when their roof cell goes. East Melbourne removed (nothing past Fitzroy Gardens). Federation Square-ish cluster on the Swanston/Flinders corner: six low, slightly skewed buildings (approximate massing).
- v5.10: each roof light blinks on its own clock (random phase, period 2.2–2.7 s), so they drift in and out of step. End-of-pancake cloud lasts 2 s longer (11–17 s), holds full density for the first 55% of its life, and lives in its own pool so crush dust can no longer recycle it early (the cut-off).
- v5.11: end cloud 50% more central: puffs start within 0.15–0.6 R of the centre (was 0.3–1.2 R) and drift out at 1.5–4.5 m/s (was 3–9).
- v5.12: end cloud capped at about 3 building widths across: puffs start at 0.5–0.9 R + 6 m (was 0.6–1.4 R + 12) and grow 0.25× their size per second (was 0.6×, which swelled them about 6× over the life). Opacity 0.75 (was 0.65) to keep it dense.
- v5.13: less dust from the hero: punches and flying smashes spawn half the dust, the charge dash a quarter, its end shockwave about a third. Collapse dust is unchanged. All dust and the end cloud are desaturated 70% towards grey. Day clock: golden hours run at 1/3 speed (three times as long), 11:00–13:00 runs at 3x; a full day is about 12% longer in real time.
- v5.14: dust fully grey: puff colours desaturated 100%, and the dust shader takes only the brightness of the sky light, not its colour, so sunset no longer tints it brown.
- v5.15: ragged blast edges: each element sees the hero's blast radius swing ±32% (smooth noise over ~3.5 m plus small per-element scatter), so holes tear unevenly instead of stepping along the grid; laser cuts stay clean. Parked cars no longer burst into chips: a hit hides the car's boxes and spawns one crumpled low-poly wreck (shared instanced mesh, 96 max) that flies, tumbles, lands, rolls flat and sleeps; later hits kick it again; it sinks away after 90 s. Reserved: broken slab lips and rebar stubs at hole edges, if frame rate allows.
- v5.16: blast radius back to exact (the ±32% swing caused too much collapse). Ragged edges are to come back as a visual-only effect on what is left standing.
- v5.17: torn edges, visual only. Each hero blast is remembered per building (last 80); every surviving slab, column, wall and window panel within 1.5x the blast radius carries the nearest blast to its shader, which cuts a noisy bite out of its edge (up to ~36% of the radius past the blast) and soots it. Concrete is drawn double-sided so a bite shows solid inside faces. Falling chunks keep their bites. The load model never sees any of it.
- v5.18: more jagged torn edges: bites reach up to ~60% of the blast radius (was ~36%), with a fine high-contrast tooth term on top; soot and reach out to 1.7x.
- v5.19: jaggedness back to v5.17. Torn edges made cheap: only pieces next to a hole are drawn with the cut-out (discard) shader, double-sided, in a small second instanced mesh per part (moved there the first time a blast lands near them, up to 1,536 per part). Everything else draws with the plain front-sided shader again, so the GPU keeps its early depth rejection. Rebuilds look up only the blasts that can reach each cell. Flight-path blasts closer than 0.6 r to the last are merged.
- v5.20: torn edges reworked: a bite can only eat in from the sides of a piece that face the blast (sides over 1.5 m), at most ~0.75 m deep and shallower further away, so no more round holes in the middle of surviving walls. Columns and beams stay square (no torn mesh at all). Blasts along a path are kept unless they repeat within 0.2 r, and each building remembers 200, so a redraw keeps the bites.
- v5.21: clean-up. Removed the dead blast-radius noise (RAG, JS value noise), the unused torn-column materials (each falling chunk made two shader materials it never used), unused locals (a Vector3 allocated per tip decision, ground counter, decorMeshes, inPark, frame accumulator, hero briefs leftovers), and folded hideElem into the shared slot lookup. No behaviour change: topple, pancake, torn-edge and car-wreck tests match before.
- v5.22: camera shake is a smooth wobble (overlapping 5–13 Hz sines) applied mostly to the camera angle, with a little vertical bob, instead of a fresh random position offset every frame (that buzz made the hero jitter on screen). Aim is unaffected. Collapse rumble now fades to nothing by 450 m (was a 15% floor out to any distance).
- v5.23: car wrecks carve like thrown trams: above 14 m/s a wreck smashes a 1.8 m sphere each step and loses 7% speed per piece it breaks, so it can knock other parked cars loose (chain reactions). Faster exits: half the hit velocity (was 0.3) plus 2 m/s extra lift, cap 55 m/s (was 40); later kicks 16–28 m/s. Wreck mesh trimmed to 56 triangles (was 176), about the same as an intact parked car.
- v5.24: chain reactions halved (a flying wreck frees half the parked cars it meets); 80 street cars on all grid streets, smashable (respawn after 30 s); cars and wrecks grabbable with F; thrown cars fly intact and crumple on first hard hit
- v5.25: landmarks: Willis Tower and 270 Park Ave (JPMorgan, with fan columns) north of Fitzroy Gardens; the Southbank Eureka-ish tower rebuilt as Eureka (gold top, red stripe). spec() takes hand-made boxes (o.boxes/o.styles/nx/ny/nz)
- v5.26: while a landmark-size building (2000+ cells) collapses, the world steps a fixed 1/30 s per frame and drawing holds 30 fps (no slow-mo; heavy frames slow the fall instead of jumping)
- v5.27: 270 Park reworked after a render: staggered tiers stepping in on alternate sides, bronze fin facade, X braces on every tier face, narrow crown
- v5.28: 270 Park: long faces straight, only the short ends step in, bronze diamonds on the stepped ends. Landmarks get tough 1.7 (support must fall further before a level fails; shoves count less); collapse physics unchanged
- v5.29: landmark toughness 1.7 -> 1.35; Willis and 270 Park moved apart (x 860 / 1176) with two rows of mid-size buildings and two ordinary towers between; low rows north of Franklin St removed (still generated then dropped, to keep the random sequence) and grassed like the plains
- v5.30: 270 Park moved to x 1040 (~110 m from Willis, domino range); landmark block filled with small/medium/large rows and three pocket parks (PARKS now drives the ground shader); 270 Park base: lobby set in 1-2 cells, 5-floor void, fans from single feet (long faces, ends, corners) with soffit panels and entrance canopies
- v5.31: landmark toughness = 0.35/0.30 (crush at ~30% of needed support); no streets, lamps or tram track north of Franklin St; Shanghai World Financial Center (101 floors, stair-stepped curved faces, top opening) north of the Willis block among tall/mid towers and three more pocket parks
- v5.32: landmark toughness 1.06 (about 6% tougher than ordinary buildings)
- v5.33: rubble mounds (visual only): a pancake that reaches the street leaves a lumpy rounded-rectangle heap on the footprint (+2 m), height 1.5 + 12% of the building (max 22 m), rising over 2.5 s; 8 slots, oldest replaced; ground shader (vertex + per-pixel normals + rubble colour)
- v5.34: mounds half as high (0.75 m + 6%, max 11 m) and earlier (back-dated 1.2 s, 2 s growth: ~60% up when the end cloud starts, full ~0.8 s later)
- v5.35: ~1 in 10 tall black-glass towers (glass 4, styles 0/6, >60 m; chosen by seed hash) have each tower box corner cut back one cell full height, for a softened corner
- v5.36: cut corners on ~66% of tall black-glass towers (23 of 38)
- v5.37: cut-corner towers now use 5.2 m cells so slim ones can be cut too (21 of 39 actually cut, was 7); TEST tower (seed 90, round: true) on the planned Burj site for inspection; burj() and its spire decor written but not placed
- v5.38: cut corners filled with instanced quarter-round dark glass (floor lines every 3.8 m), in 6-floor bands tied to the neighbouring cell; one draw call for the city
- v5.39: corner glass now one piece per floor (6-segment quarter-round), so it breaks away floor by floor with the building
- v5.40: corner quarter-rounds now use the facade shell material with the building's own style data, so windows and floor lines wrap round the curve; one instanced mesh per quadrant.
- v5.41: stadium stands rebuilt as six stepped tiers per segment with sloped crowd panels (canvas texture, tied per cell); a footy match (18 red, 18 blue dots and a ball) drawn into a canvas over the field at 12 Hz; players flee and fade once any crowd panel is destroyed.
- v5.42: stadium roof: a cantilevered canopy per cell off the back wall, reaching 66% over the seats and rising 5 m toward the field, with a dark fascia; tied to the back wall's top floor.
- v5.43: Burj Khalifa placed at (1075, 305), replacing the cut-corner test tower: core plus three stepped wings (4 buildings), 154 floors and spire; structurally sound at rest.
