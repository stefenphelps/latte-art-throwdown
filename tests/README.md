# Pour and phone checks

Run `node --test tests/phone.test.js` for simulated sensor, permission, calibration and camera checks.

Run `npm run dev` and open these paths on the local server.

- [Campaign pours](pours.html) shows the campaign template, foam readback and rendered cup. Add `?fps=60` or `?fps=120` to vary the simulated time step. These are input replays, not device performance measurements.
- [Phone grid](compact.html) runs the same inputs at the smaller dye resolution.
- [Phone controls](mobile.html) simulates a touch device and orientation samples. Use [permission denied](mobile.html?permission=denied) to check the fallback.

The campaign replay sends projected pointer coordinates and adjusts the controller's height and flow. It uses the game engine and existing scores. The extra band counts report distinct foam regions along six vertical lines at either side of the center. They catch merged leaves that shape overlap can miss. Check the rendered row for broken connections, asymmetry and edge artifacts.

The [Rosetta reference](https://www.youtube.com/shorts/zpjzyAPLfkI) shows a stationary wiggle followed by a retreat, heart and cut. The replay uses estimated timing and amplitude. The other pours use the campaign guides.

## Physical phone check

Use a trusted HTTPS origin. Hold the phone angled up with the display toward you, select a level, and allow motion access if asked. Keep still until the phone icon appears. Tap ⌖ to set a comfortable neutral position.

1. Translate the phone right, forward and down in separate short strokes. The cup should move left, move toward you and grow in the view. Check that the view settles when the phone stops.
2. Tilt the top edge away to pour. Return to neutral to stop. Roll to wiggle and twist to adjust reach. Check the same movements in landscape after recentering.
3. Lower the phone to float white foam, then lift to cut. Holding the screen also dips the tip. Drag vertically to adjust reach.
4. Switch to touch controls and confirm the orbit camera returns. Reset the cup and check for unintended flow.

Position is relative and can drift. The app uses gravity-free acceleration when available. Orientation-only devices can use roll, twist and touch.
