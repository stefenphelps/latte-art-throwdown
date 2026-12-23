import SwiftUI
import WebKit
import ARKit
import CoreMotion
import AVFoundation

@MainActor
func configureAudioSession() {
    let audio = AVAudioSession.sharedInstance()
    try? audio.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    try? audio.setActive(true)
}

/// Hardware gyroscope + gravity sensor fusion for lag-free, yaw-independent pouring tilt.
@MainActor
final class GyroTiltSampler {
    private let motion = CMMotionManager()
    private(set) var pitchDeg: Float?

    func start() {
        guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
        motion.deviceMotionUpdateInterval = 1.0 / 100.0
        motion.startDeviceMotionUpdates(using: .xArbitraryZVertical)
    }

    func stop() {
        motion.stopDeviceMotionUpdates()
        pitchDeg = nil
    }

    /// Portrait forward-pour pitch in degrees (+X right, +Y top, +Z out of screen toward user):
    /// upright = 0°, tilted forward/down (top edge away, screen facing up) = positive (+90° flat face-up),
    /// lifted/tilted back toward user = negative. Matches WorldMotion.tilt() sign convention exactly.
    func samplePitchDeg() -> Float? {
        guard let dm = motion.deviceMotion else { return pitchDeg }
        let g = dm.gravity
        let deg = Float(atan2(-g.z, -g.y) * (180.0 / .pi))
        if deg.isFinite {
            pitchDeg = deg
        }
        return pitchDeg
    }
}

@main
struct LatteArtThrowdownApp: App {
    @StateObject private var dual = DualCoordinator()

    var body: some Scene {
        WindowGroup {
            ZStack {
                Game(dual: dual).ignoresSafeArea()
                if dual.role == .pitcher {
                    PitcherControllerView(dual: dual)
                        .transition(.opacity)
                }
            }
            .statusBarHidden()
        }
    }
}

struct Game: UIViewRepresentable {
    let dual: DualCoordinator

    func makeCoordinator() -> Tracking {
        let tracking = Tracking()
        tracking.dual = dual
        dual.onPauseSoloTracking = { [weak tracking] in
            tracking?.stop()
        }
        return tracking
    }

    func makeUIView(context: Context) -> WKWebView {
        configureAudioSession()
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.setURLSchemeHandler(GameFiles(), forURLScheme: "throwdown")
        config.userContentController.add(context.coordinator, name: "worldTracking")
        config.userContentController.add(context.coordinator, name: "dualTracking")
        config.userContentController.add(context.coordinator, name: "shareResult")
        let view = WKWebView(frame: .zero, configuration: config)
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.navigationDelegate = context.coordinator
        context.coordinator.view = view
        dual.webView = view
        view.load(URLRequest(url: URL(string: "throwdown://game/index.html")!))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    static func dismantleUIView(_ view: WKWebView, coordinator: Tracking) {
        coordinator.stop()
        coordinator.dual?.disconnect()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "shareResult")
        view.configuration.userContentController.removeScriptMessageHandler(forName: "dualTracking")
        view.configuration.userContentController.removeScriptMessageHandler(forName: "worldTracking")
    }
}

// Serve the shared ES modules from the signed application bundle.
final class GameFiles: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let types = ["html":"text/html", "css":"text/css", "js":"text/javascript", "png":"image/png", "svg":"image/svg+xml", "mp4":"video/mp4"]
        guard let url = task.request.url, url.host == "game",
              let type = types[url.pathExtension],
              let root = Bundle.main.resourceURL,
              !url.pathComponents.contains(".."),
              let data = try? Data(contentsOf: root.appendingPathComponent(url.path))
        else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
          headerFields: ["Content-Type": type == "image/png" || type == "video/mp4" ? type : type + "; charset=utf-8", "Access-Control-Allow-Origin":"*"])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@MainActor
final class Tracking: NSObject, WKScriptMessageHandler, WKNavigationDelegate, @preconcurrency ARSessionDelegate {
    weak var view: WKWebView?
    weak var dual: DualCoordinator?
    private var session: ARSession?
    private let gyro = GyroTiltSampler()
    private var requested = false
    private var sending = false
    private var limited = false
    private var generation = 0

    override init() {
        super.init()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(pause), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(resumeTracking), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        decisionHandler(url?.scheme == "throwdown" && url?.host == "game" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        dual?.pushCurrentStateToJS()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        stop()
        dual?.disconnect()
        webView.reload()
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else { return }
        if message.name == "dualTracking" {
            dual?.handleJSMessage(message.body)
            return
        }
        guard let command = message.body as? String else { return }
        if message.name == "shareResult" {
            shareResult(command)
            return
        }
        if command == "stop" { stop(); return }
        guard command == "start" else { return }
        if let dual, dual.role != .none { return }
        requested = true
        guard ARWorldTrackingConfiguration.isSupported else { fail("unsupported"); return }
        if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
            Task {
                _ = await AVCaptureDevice.requestAccess(for: .video)
                resumeTracking()
            }
        } else { resumeTracking() }
    }

    private func shareResult(_ base64: String) {
        guard let view, let presenter = view.window?.rootViewController,
              presenter.presentedViewController == nil,
              let data = Data(base64Encoded: base64), let image = UIImage(data: data) else { return }
        let sheet = UIActivityViewController(activityItems: [image], applicationActivities: nil)
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        }
        presenter.present(sheet, animated: true)
    }

    @objc private func resumeTracking() {
        guard requested, session == nil, UIApplication.shared.applicationState != .background else { return }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .notDetermined: return
        case .authorized: break
        default: fail("denied"); return
        }
        configureAudioSession()
        let config = ARWorldTrackingConfiguration()
        config.worldAlignment = .gravity
        let tracking = ARSession()
        session = tracking
        tracking.delegateQueue = .main
        tracking.delegate = self
        UIApplication.shared.isIdleTimerDisabled = true
        gyro.start()
        tracking.run(config)
        view?.evaluateJavaScript("window.cremaAudioResume?.()")
    }

    @objc private func pause() {
        gyro.stop()
        guard let tracking = session else { return }
        tracking.delegate = nil
        tracking.pause()
        session = nil
        generation += 1
        sending = false
        if dual?.role == .none {
            UIApplication.shared.isIdleTimerDisabled = false
        }
        send("limited")
    }

    func stop() {
        requested = false
        pause()
    }

    private func fail(_ reason: String) {
        stop()
        send(reason)
    }

    private func send(_ status: String) {
        view?.evaluateJavaScript("window.cremaPose?.('\(status)')")
    }

    func session(_ session: ARSession, didFailWithError error: Error) {
        if session === self.session { fail("failed") }
    }

    func sessionWasInterrupted(_ session: ARSession) {
        if session === self.session { send("limited") }
    }

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard session === self.session, let view else { return }
        // Stream poses for both .normal and .limited (VIO + IMU still provide smooth 60 Hz pose indoors
        // over smooth desks or dim lighting); only pause when tracking is completely .notAvailable.
        if case .notAvailable = frame.camera.trackingState {
            if !limited { send("limited") }
            limited = true
            return
        }
        limited = false
        guard !sending else { return }
        // Portrait is locked. ARCamera +Y is screen right (c.1) and -X is screen top (-c.0).
        // Shift 3D anchor 6.5 cm down from the rear camera lens to the hand-grip pivot
        // (p_grip = p_cam - 0.065 * top = p_cam + 0.065 * c.0) so tilting the wrist to pour
        // rotates in place instead of swinging the aim forward across the cup.
        let c = frame.camera.transform.columns
        let pivotOffset: Float = 0.065
        let px = c.3.x + c.0.x * pivotOffset
        let py = c.3.y + c.0.y * pivotOffset
        let pz = c.3.z + c.0.z * pivotOffset
        var pose: [Float] = [px, py, pz, c.1.x, c.1.y, c.1.z, -c.0.x, -c.0.y, -c.0.z]
        if let gyroPitch = gyro.samplePitchDeg() {
            pose.append(gyroPitch)
        }
        guard pose.allSatisfy({ $0.isFinite }) else { send("limited"); return }
        // Drop frames while WebKit is busy, never enqueue camera images or ARFrames.
        sending = true
        let token = generation
        view.evaluateJavaScript("window.cremaPose?.(\(pose))") { [weak self] _, _ in
            if self?.generation == token { self?.sending = false }
        }
    }
}
