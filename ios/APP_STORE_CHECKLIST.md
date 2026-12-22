# App Store Publishing Checklist — Latte Art Throwdown

Everything required inside Xcode (App Icon, Asset Catalog, Launch Screen color, Privacy Manifest, Export Compliance, Bonjour/Local Network/Camera/Photos descriptions, and Archive scheme) is already configured in [LatteArtThrowdown.xcodeproj](LatteArtThrowdown.xcodeproj).

## 1. One-time Apple Developer & Xcode Setup
1. Open [LatteArtThrowdown.xcodeproj](LatteArtThrowdown.xcodeproj) in Xcode.
2. Select the **LatteArtThrowdown** target → **Signing & Capabilities**.
3. Check **Automatically manage signing** and pick your **Apple Developer Team**.
4. Update **Bundle Identifier** if `com.latteartthrowdown.app` is already registered by another team (e.g., `com.yourname.latteartthrowdown`).
5. Under **General → Identity**, confirm **Version** (`1.0`) and **Build** (`1`) — increment **Build** for every new TestFlight or App Store upload.

## 2. Archive & Upload to App Store Connect
1. In Xcode's top toolbar, select **Any iOS Device (arm64)** as the run destination.
2. Choose **Product → Archive**.
3. When Organizer opens, select the new archive and click **Distribute App → App Store Connect → Upload**.
4. Wait ~5–15 minutes for processing in [App Store Connect](https://appstoreconnect.apple.com) — you can test immediately via **TestFlight** on your iPhones before submitting for public review.

## 3. App Store Connect Metadata (Ready to Paste)
- **App Name**: `Latte Art Throwdown`
- **Subtitle**: `1:1 ARKit Latte Art Pouring`
- **Primary Category**: `Games` → Subcategories: `Simulation`, `Casual`
- **Age Rating**: `4+` (No violence, no user-generated public feeds, no ads, no IAPs)
- **Export Compliance**: Automatically handled (`ITSAppUsesNonExemptEncryption = false` in `Info.plist`)
- **App Privacy**: **Data Not Collected** (`NSPrivacyTracking = false`, zero analytics, zero third-party SDKs, all camera frames & progress stay on-device).
- **Keywords**: `latte art,coffee,barista,espresso,milk,fluid physics,ARKit,rosetta,tulip,cafe`
- **Description**:
  > Pour real-time latte art using your iPhone like a barista's steaming pitcher.
  >
  > Latte Art Throwdown combines a 2D Navier-Stokes microfoam fluid simulation with 1:1 physical ARKit motion tracking. Move your phone in 3D space to aim, dip within 2 cm to float crisp white microfoam, lift high to dive and cut sharp heart tips, and tilt forward to control your pour rate.
  >
  > • 10 Café Campaign Levels — Master The Dot, Classic Heart, 3-Stack Tulip, Classic Rosetta, Graceful Swan, Paw Print, Twin Hearts, Daisy, Butterfly, and Phoenix.
  > • Free Pour Lab — Practice freely and dial in milk viscosity, bloom, and camera angles.
  > • Solo 1:1 ARKit or Touch — Play with a single iPhone using ARKit motion tracking, or switch to touch controls anytime.
  > • Optional Two-iPhone Barista Mode — Pair two nearby iPhones peer-to-peer so one hand holds the Mug (showing the cup live in your palm with real manual tilt, spin, and spill physics) while the other hand pours as the Pitcher.

## 4. App Review Notes (Copy into App Store Connect → App Review Information)
> **How to test Latte Art Throwdown:**
> - **Solo Mode (1 iPhone)**: Select any level or Free Pour. Grant Camera permission for 1:1 ARKit motion tracking (camera frames never leave the device and are used strictly for spatial position/tilt), hold the phone over a textured surface, tap **Set center**, then move/lower/tilt to pour. You can also tap the **AR** button in the top-right corner at any time to switch to touch controls (drag to pour, spread/pinch two fingers to change height).
> - **Optional Two-iPhone Mode (2 iPhones)**: Tap **2-Phone** on the World Map (or **2📱** in a level). Choose **This iPhone = Mug** on one iPhone and **This iPhone = Pitcher** on the second iPhone. They pair automatically over local peer-to-peer MultipeerConnectivity (`_latteart-ar._tcp` / `_latteart-ar._udp`). Two-iPhone mode is completely optional and is not required to enjoy any level.
> - **Photo Library**: Only requested if the user taps **Share result** and chooses **Save Image** in the native iOS share sheet.

## 5. Required Screenshots & URLs in App Store Connect
- **Screenshots**: Capture 3–5 portrait screenshots on a 6.9" (or 6.7" / 6.5") iPhone (World Map, pouring a Rosetta/Heart/Swan, Score & Share screen, optional Pitcher Controller HUD).
- **Support URL & Privacy Policy URL**: Host a simple page (for example on your Netlify site) stating that Latte Art Throwdown collects no personal data, processes ARKit camera frames solely on-device, and uses Local Network solely for optional peer-to-peer two-iPhone pairing.

## 6. Note on Café Brand Names & Logos (Before Public App Store Submission)
The campaign levels currently reference real-world coffee shop names and logos (Wawa, Starbucks, PERC, Valor, Buddy Brew, Mountaineer, Foxtail, Haggard, Onyx). For personal TestFlight testing this is fine, but before submitting publicly to the App Store, Apple Review Guideline **4.1 / 5.2 (Intellectual Property)** may ask for trademark authorization or require replacing third-party café names/logos in [src/shops.js](../src/shops.js) and `src/brands/` with original fictional cafés.
