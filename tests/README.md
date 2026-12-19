# Pour and phone checks

Run `node --test tests/*.test.js` for simulated sensor, permission, calibration and camera checks.

Run `npm run dev` and open these paths on the local server.

- [Campaign pours](pours.html) shows the campaign template, foam readback and rendered cup. Add `?fps=60` or `?fps=120` to vary the simulated time step. These are input replays, not device performance measurements.
- [Original inputs](pours.html?original=1) replays the previous Rosetta and Swan gestures, including the previous Swan cup orientation. [Moving approach](pours.html?moving=1) starts the Swan away from its landing point to check for runaway spreading.
- [Phone grid](compact.html) runs the same inputs at the smaller dye resolution.
- [Phone controls](mobile.html) simulates tilt and drags. Try Forward, Right, Pour and Stop with both height presets. Use [permission denied](mobile.html?permission=denied) to check the fallback.

The ten-level campaign replay sends projected pointer coordinates and adjusts the controller's height and flow. It uses the game engine and existing scores. The extra band counts report distinct foam regions along six vertical lines at either side of the center. They catch merged leaves that shape overlap can miss. The Rosetta must show at least five bands on each side. The Swan must have a connected foam path between the head and body regions. Check the rendered row and intermediate phases for symmetry, edge artifacts and the shape of the fold. These checks do not measure video similarity.

Levels 6–10 check both the positive replay and two controls. Each ideal target should earn five stars and a replay of the level-one Dot should fail. Scoring in these levels compares foam and crema at the same distance from the center to reward gaps between shapes.

## Pour references

| Level | Video | What to compare |
| --- | --- | --- |
| Dot | [Sage Appliances](https://www.youtube.com/watch?v=EQM7Kt4_T-0&t=30s) | A steady low stream expands a central patch surrounded by crema. |
| Heart | [Barista Experience Academy](https://www.youtube.com/watch?v=rtsdd1NLo4M&t=223s) | Compare the bloom, lift and taper through the center. |
| Tulip | [Wolff Coffee Roasters](https://www.youtube.com/watch?v=fbg-cHHgC2c&t=140s) | Compare the start of each new layer and how preceding layers move. The campaign uses three drops. |
| Rosetta | [Barista Swag](https://www.youtube.com/shorts/zpjzyAPLfkI) | Wiggle in place until the lines curl around the spout. Retreat with decreasing amplitude, pause for the crown and lift through the center. |
| Swan | [Coffee to Art](https://www.youtube.com/watch?v=-ba-RBLIYes&t=10s) and [Swan tutorial](https://www.youtube.com/watch?v=m55ylEGqGmo&t=406s) | Spread the base, form a body, taper the wing and fold down one edge into the neck. Finish with a curved head and short flick. |

The replays estimate timing, height and flow. The first three retain the campaign inputs. The Swan is mirrored to face right as in the campaign. Its cup starts turned to let the player retreat toward the pitcher while building the wing. The game's template scores are independent of the videos.

## Physical phone check

Use a trusted HTTPS origin. Hold the phone angled up with the display toward you, select a level, and allow motion access if asked. Keep still until the phone icon appears. Tap ⌖ to set a comfortable neutral position.

1. Drag anywhere on the cup to aim. Check the dot follows your finger in both axes. Lift and re-grab elsewhere without moving the dot.
2. Tilt the top edge away to pour. Return to neutral to stop. Turning the phone sideways should reset neutral. Check aiming in landscape.
3. Tap Foam while dragging to draw, then Lift to cut. Adjust the slider for intermediate heights. The readout shows simulated clearance. Height should hold through every gesture.
4. Move the phone forward, back, up and down without tilting it. Aim, height and flow should stay fixed.
5. Switch to touch controls and confirm the orbit camera returns. Reset the cup and check for unintended flow.
