# Latte Art Throwdown for iPhone

Open [LatteArtThrowdown.xcodeproj](LatteArtThrowdown.xcodeproj) in Xcode. The iPhone target uses SwiftUI and ARKit for tracking and WKWebView for the shared WebGL game. The target copies the repository's index.html, styles.css and src directory into the app on build. No web server, external packages or network connection are needed. Progress is local to the app and separate from Safari.

## Run on a device

1. Connect a world-tracking capable iPhone with iOS 16 or later. Select it as the run destination. ARKit needs a physical device.
2. Select the LatteArtThrowdown target, open Signing & Capabilities and choose your team. Change the bundle identifier if Xcode reports that it is unavailable. Enable Developer Mode on the phone if requested.
3. Run the app, select Free Pour and allow camera access. In portrait, point the rear camera toward a well-lit textured surface. Move slowly until **Set center** appears.
4. Hold the phone at a comfortable angle with the screen toward you. Tap **Set center** to place the tip 10 cm above the center of the coffee. Keep room underneath to lower the phone.
5. Move the phone to aim. Tilt the top away from you to pour. Lower to draw foam, lift to cut and return to your initial angle to stop. Tap ⌖ to recenter. Tap **AR** to switch to touch. Returning to the map stops tracking.

## Check the scale

Use a ruler beside the phone and keep its orientation steady. Measure from the rear camera. From center, 2.5 cm right or forward should move the dot halfway to the right or top edge of the indicator. Lowering by 8 cm should change the clearance from 10 cm to 2 cm. Return to center and check for drift. Rotate around the rear camera to isolate tilt. Rotating around your wrist also translates the camera.

The tracked reference point is the ARKit camera. The cup has a nominal 5 cm radius. The game's existing playable radius ends at 4.3 cm and flow stops outside it. Clearance is limited to 1.27–15.24 cm. Forward pitch changes the pitcher angle degree for degree relative to its starting angle. The flow curve retains the game's 4.5° dead zone and reaches full flow at 31.5° at default sensitivity. The tip camera keeps the coffee in view. Roll and yaw do not steer the tip.

Test tracking loss by covering the rear camera until tracking pauses. Restore the view and set center again before continuing. Missing poses for over 250 ms also disarm pouring. Tracking quality, latency and drift depend on the device, lighting and scene. Camera images stay in the native session. The game receives only tracking status and pose values.

## Two-iPhone Barista Mode (Mug + Pitcher)

You can pair two iPhones peer-to-peer over MultipeerConnectivity (no server or Wi-Fi router required) so one hand holds the Mug and the other hand holds the Pitcher:

1. Install and open Latte Art Throwdown on both iPhones.
2. On the **Mug iPhone** (cup hand), tap **2-Phone** in the top corner (or **2📱** in a level) and choose **This iPhone = Mug**. Open any level or Free Pour.
3. On the **Pitcher iPhone** (pouring hand), tap **2-Phone** and choose **This iPhone = Pitcher**. The phones discover and pair automatically over local Wi-Fi Direct / Bluetooth, and the Pitcher phone switches to the live **Pitcher Controller** HUD.
4. Hold the **Mug iPhone** face-up in your cup hand (tilted slightly toward the pitcher at the start) and hold the **Pitcher iPhone** ~10 cm above the center of the Mug screen. Tap **Set Center / Sync Both** on either phone.
5. Pour like a real barista:
   - **Move either phone in 3D** for 1:1 relative aim and clearance height (raising the mug or lowering the pitcher both bring the spout closer to the coffee).
   - **Tilt the Mug phone** toward the pitcher when the cup is low, then **slowly level it flat** as the cup fills — leaving the mug tilted too steeply as it fills spills coffee over the tilted rim.
   - **Spin the Mug phone** in your hand to rotate the cup 360° without touching any buttons.
   - **Tilt the Pitcher phone forward** to control flow speed, and use the Pitcher HUD's **Fresh Shot** and **Serve Latte** buttons without putting either phone down.

## Verify without signing

Run from the repository root.

```sh
node --test tests/*.test.js
xcodebuild -project ios/LatteArtThrowdown.xcodeproj -scheme LatteArtThrowdown -configuration Release -destination generic/platform=iOS -derivedDataPath /tmp/latte-art-ios-dd CODE_SIGNING_ALLOWED=NO build
```

The unsigned build checks compilation and packaging. Use the device steps above for real tracking.
