# Latte Art Throwdown

Run `npm run dev` and open [localhost:5173](http://localhost:5173). The game uses native JavaScript modules and WebGL 2. It has no npm dependencies.

- `npm test` runs the Node tests.
- [Browser and device checks](tests/README.md) cover the ten pour replays, mobile controls and scoring.
- `npm run build` copies the web app to `dist/` for Netlify. Edit the source files directly. Rebuilding replaces the contents of `dist/`.
- The [iOS app](ios/README.md) loads the same game and supplies ARKit poses.

## Where to make changes

| Area | Source |
| --- | --- |
| Level order, art targets and scoring | [levels.js](src/levels.js), [scoring.js](src/scoring.js) |
| Café names, palettes, logos and bags | [shops.js](src/shops.js), [brand sources](BRAND-SOURCES.md) |
| Map, progression and baristas | [worldMap.js](src/worldMap.js), [cafeArt.js](src/cafeArt.js) |
| Room, window and counter | [cafeScene.js](src/cafeScene.js), [cafeWall.js](src/cafeWall.js), [counter.js](src/counter.js) |
| Camera presets, intro and projection | [cameraControls.js](src/cameraControls.js), [cup3d.js](src/cup3d.js), [physicsConfig.js](src/physicsConfig.js) |
| Touch, mouse, tilt and ARKit input | [pitcherControls.js](src/pitcherControls.js), [phoneMotion.js](src/phoneMotion.js), [worldMotion.js](src/worldMotion.js) |
| Milk simulation and rendering | [fluidEngine.js](src/fluidEngine.js), [simulationShaders.js](src/simulationShaders.js), [displayShader.js](src/displayShader.js) |

[main.js](src/main.js) connects the screens and runs the frame loop. Each frame, the controller converts input into a pour, the engine advances the milk simulation, and the display shader draws the scene. Scoring reads the simulation texture, so changing the camera leaves the score independent of the viewing angle.
