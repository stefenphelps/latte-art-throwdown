# Pour and phone checks

Run `node --test tests/phone.test.js` for simulated sensor, permission, calibration and camera checks.

Run `npm run dev` and open these paths on the local server.

- [Campaign pours](pours.html) shows the campaign template, foam readback and rendered cup. Add `?fps=60` or `?fps=120` to vary the simulated time step. These are input replays, not device performance measurements.
- [Original inputs](pours.html?original=1) replays the previous Rosetta and Swan gestures, including the previous Swan cup orientation. [Moving approach](pours.html?moving=1) starts the Swan away from its landing point to check for runaway spreading.
- [Phone grid](compact.html) runs the same inputs at the smaller dye resolution.
- [Phone controls](mobile.html) simulates a touch device, orientation and rest-to-rest 8 cm vertical strokes. Select Lower 8 cm and Raise 8 cm from a neutral hold. Check the in-game readout again after tapping Foam or Lift. Use [permission denied](mobile.html?permission=denied) to check the fallback.

The campaign replay sends projected pointer coordinates and adjusts the controller's height and flow. It uses the game engine and existing scores. The extra band counts report distinct foam regions along six vertical lines at either side of the center. They catch merged leaves that shape overlap can miss. The Rosetta must show at least five bands on each side. The Swan must have a connected foam path between the head and body regions. Check the rendered row and intermediate phases for symmetry, edge artifacts and the shape of the fold. These checks do not measure video similarity.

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

1. Translate the phone right, forward and down in separate short strokes. The cup should move left, move toward you and grow in the view. Check that the view settles when the phone stops.
2. Tilt the top edge away to pour. Return to neutral to stop. Roll to wiggle and twist to adjust reach. Check the same movements in landscape after recentering.
3. Lower the phone about 7–8 cm to float white foam, then lift to cut. The height in centimeters is the simulated spout clearance. Holding the cup area also dips the tip temporarily. Drag vertically there to adjust reach.
4. Tap Foam or Lift, or drag the height slider, to lock height independently of tilt. Tap Use motion to resume physical height changes from a fresh high position. The motion button only appears when acceleration samples are available.
5. Switch to touch controls and confirm the orbit camera returns. Reset the cup and check for unintended flow.

Position is relative and can drift. The app uses gravity-free acceleration when available. Orientation-only devices can use roll, twist and touch.
