# Pour and phone checks

Run `node --test tests/*.test.js` for simulated sensor, permission, calibration and camera checks.

Run `npm run dev` and open these paths on the local server.

- [Campaign pours](pours.html) shows the campaign template, foam readback and rendered cup. Add `?fps=60` or `?fps=120` to vary the simulated time step. These are input replays, not device performance measurements.
- [Original inputs](pours.html?original=1) replays the previous Rosetta and Swan gestures, including the previous Swan cup orientation. [Moving approach](pours.html?moving=1) starts the Swan away from its landing point to check for runaway spreading.
- [Phone grid](compact.html) runs the same inputs at the smaller dye resolution.
- [Phone controls](mobile.html) simulates tilt and drags. Try Forward, Right, Pour and Stop with both height presets. Use [permission denied](mobile.html?permission=denied) to check the fallback.

[Mobile frame timing](mobile.html?profile=1) runs the game at a 390 × 740 CSS viewport with simulated tilt and a repeated side-to-side pour. Keep the tab foregrounded. It reports the drawing buffer size, mean animation callback rate and 95th-percentile frame interval for idle, pitcher tip and barista views. Run on the target phone to check device performance. The replay timing options above only set simulation steps.

The ten-level campaign replay sends projected pointer coordinates and adjusts the controller's height and flow. It uses the game engine and existing scores. The extra band counts report distinct foam regions along six vertical lines at either side of the center. They catch merged leaves that shape overlap can miss. The Rosetta must show at least five bands on each side. The Swan must have a connected foam path between the head and body regions. Check the rendered row and intermediate phases for symmetry, edge artifacts and the shape of the fold. These checks do not measure video similarity.

Levels 6–10 check both the positive replay and two controls. Each ideal target should earn five stars and a replay of the level-one Dot should fail. Scoring in these levels compares foam and crema at the same distance from the center to reward gaps between shapes.

## Pour behavior

- The [Prima Coffee video transcript](https://prima-coffee.com/learn/video/blog/video-overview-how-to-pour-latte-art/how-pour-latte-art-overview) covers how a low stream blooms and how changing flow and retreat speed shapes Rosetta leaves and the Swan wing.
- [Decent’s pouring guide](https://decentespresso.com/docs/everybody_latte_arts) and [Barista Hustle’s height lesson](https://www.baristahustle.com/lesson/msla-4-02-pouring-from-a-height-the-pin-drop-technique/) informed the height range. Compare a near-surface wiggle around 1 cm with an 8–10 cm mixing pour. At equal flow and duration the fill should match.
- The discharge curve, initial stream speed and foam transition are game approximations. The surface solver models a two-dimensional layer. A high pour affects bulk mixing and local submersion.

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

## Comparing overhead video

Use the public 960 × 540 previews of BlackBoxGuild’s [Rosetta](https://elements.envato.com/rosetta-free-pour-latte-art-coffee-art-4k-NVLML83) and [Swan](https://elements.envato.com/swan-free-pour-latte-art-coffee-art-4k-TTGAHFG). Media is external. The frame numbers and color thresholds are specific to these edits.

1. Open [standard gestures](pours.html?trace=1) or [overhead gestures](pours.html?trace=1&overhead=1) in a 390 × 740 viewport at the default 30 Hz. The latter estimates a longer Rosetta retreat and a higher, straighter Swan wing. Both use the regular scoring and connectivity checks.
2. Download each raw trace from the page. Each frame contains 128 × 128 unsigned bytes of foam, starting after the mixing pour. The browser console also exposes `window.pourTrace` with the pitcher state per frame.
3. With Python, NumPy, OpenCV and local preview files available, run from the project root.

```sh
python3 tests/compare_pours.py rosetta rosetta.mp4 rosetta.raw
python3 tests/compare_pours.py swan swan.mp4 swan.raw
```

The script fits the coffee boundary to stabilize each frame, mirrors the Swan, and aligns the gestures by hand-selected phase landmarks. Base overlap uses rows 68–127 to exclude the spout during frames 154–262 for Rosetta and 45–146 for Swan. Final overlap uses the entire settled game mask against frames 325–335 and 329–339 respectively. Both report median intersection over union after a Gaussian blur of 2.25 pixels. Higher means closer overlap. The watermark, occlusion, lighting and estimated gestures limit precision. These comparisons measure visible foam placement and do not affect game scores.
