import SwiftUI
import WebKit
import ARKit
import AVFoundation
import MultipeerConnectivity

enum DualRole: String {
    case none
    case mug
    case pitcher
}

struct PitcherHudState: Codable, Equatable {
    var levelName: String = "Latte Art Throwdown"
    var tracking: String = "ready"
    var heightCm: Double = 10.0
    var flow: Double = 0.0
    var pitchDeg: Int = 0
    var cx: Double = 0.0
    var cy: Double = 0.0
    var fillPct: Int = 36
    var mugTiltDeg: Int = 0
    var maxSafeTiltDeg: Int = 36
    var spilled: Bool = false
    var canServe: Bool = false
}

// Peer-to-peer MultipeerConnectivity + dual-hand ARKit coordinator.
// - Mug phone advertises "latteart-ar", runs its own ARSession for mug pose/tilt/spin,
//   and forwards both poses into the shared WebGL game.
// - Pitcher phone browses & connects automatically, runs its own 60 Hz ARSession, streams
//   compact 37-byte binary poses to the Mug phone, and shows a native SwiftUI Pitcher HUD.
@MainActor
final class DualCoordinator: NSObject, ObservableObject {
    static let serviceType = "latteart-ar"

    private enum PacketTag: UInt8 {
        case pitcherPose = 1
        case pitcherLimited = 2
        case command = 3
        case hud = 4
    }

    weak var webView: WKWebView?
    var onPauseSoloTracking: (() -> Void)?

    @Published private(set) var role: DualRole = .none
    @Published private(set) var connectedPeerName: String = ""
    @Published private(set) var isConnected: Bool = false
    @Published private(set) var statusText: String = ""
    @Published private(set) var localTrackingNormal: Bool = false
    @Published private(set) var hud = PitcherHudState()

    private let myPeerID = MCPeerID(displayName: UIDevice.current.name)
    private var mcSession: MCSession?
    private var advertiser: MCNearbyServiceAdvertiser?
    private var browser: MCNearbyServiceBrowser?

    private var arSession: ARSession?
    private let gyro = GyroTiltSampler()
    private var arActiveRequested = false
    private var localLimited = false
    private var sendingMugPose = false
    private var sendingPitcherPose = false
    private var generation = 0

    private var wasInFoamZone = false
    private var wasSpilled = false

    override init() {
        super.init()
        let nc = NotificationCenter.default
        nc.addObserver(self, selector: #selector(handleWillResignActive), name: UIApplication.willResignActiveNotification, object: nil)
        nc.addObserver(self, selector: #selector(handleDidBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    // MARK: - Public Controls (from JS bridge or Pitcher HUD)

    func handleJSMessage(_ body: Any) {
        guard let dict = body as? [String: Any], let type = dict["type"] as? String else { return }
        switch type {
        case "hostMug":
            startAsMug()
        case "joinPitcher":
            startAsPitcher()
        case "disconnect":
            disconnect()
        case "resume":
            if role == .mug {
                arActiveRequested = true
                ensureCameraAndStartAR()
            }
        case "pause":
            if role == .mug {
                arActiveRequested = false
                pauseAR()
            }
        case "hud":
            sendHudFromMug(dict)
        default:
            break
        }
    }

    func startAsMug() {
        teardownPeerAndAR()
        onPauseSoloTracking?()
        role = .mug
        statusText = "Waiting for Pitcher iPhone… Open Latte Art Throwdown on your second iPhone and pick Pitcher."
        let session = makeMCSession()
        mcSession = session
        let adv = MCNearbyServiceAdvertiser(peer: myPeerID, discoveryInfo: ["role": "mug"], serviceType: Self.serviceType)
        adv.delegate = self
        adv.startAdvertisingPeer()
        advertiser = adv
        pushStateToJS()
    }

    func startAsPitcher() {
        teardownPeerAndAR()
        onPauseSoloTracking?()
        role = .pitcher
        hud = PitcherHudState()
        statusText = "Searching for Mug iPhone… Open Latte Art Throwdown on your Mug iPhone and pick Mug."
        webView?.evaluateJavaScript("window.cremaSuspendForPitcher?.(true)")
        let session = makeMCSession()
        mcSession = session
        let br = MCNearbyServiceBrowser(peer: myPeerID, serviceType: Self.serviceType)
        br.delegate = self
        br.startBrowsingForPeers()
        browser = br
        arActiveRequested = true
        ensureCameraAndStartAR()
        pushStateToJS()
    }

    func disconnect() {
        teardownPeerAndAR()
        role = .none
        isConnected = false
        connectedPeerName = ""
        statusText = ""
        localTrackingNormal = false
        UIApplication.shared.isIdleTimerDisabled = false
        webView?.evaluateJavaScript("window.cremaSuspendForPitcher?.(false)")
        pushStateToJS()
    }

    func pushCurrentStateToJS() {
        webView?.evaluateJavaScript("window.cremaSuspendForPitcher?.(\(role == .pitcher ? "true" : "false"))")
        pushStateToJS()
    }

    func sendCommand(_ command: String) {
        guard let session = mcSession, !session.connectedPeers.isEmpty else { return }
        let impact = UIImpactFeedbackGenerator(style: .medium)
        impact.impactOccurred()
        guard let payload = try? JSONSerialization.data(withJSONObject: ["cmd": command]) else { return }
        var packet = Data([PacketTag.command.rawValue])
        packet.append(payload)
        try? session.send(packet, toPeers: session.connectedPeers, with: .reliable)
    }

    // MARK: - Internal Session & ARKit Lifecycle

    private func makeMCSession() -> MCSession {
        let session = MCSession(peer: myPeerID, securityIdentity: nil, encryptionPreference: .required)
        session.delegate = self
        return session
    }

    private func teardownPeerAndAR() {
        arActiveRequested = false
        pauseAR()
        advertiser?.stopAdvertisingPeer()
        advertiser?.delegate = nil
        advertiser = nil
        browser?.stopBrowsingForPeers()
        browser?.delegate = nil
        browser = nil
        mcSession?.delegate = nil
        mcSession?.disconnect()
        mcSession = nil
        isConnected = false
        connectedPeerName = ""
    }

    private func ensureCameraAndStartAR() {
        guard arActiveRequested, role != .none else { return }
        guard ARWorldTrackingConfiguration.isSupported else {
            statusText = "ARKit world tracking is not supported on this device."
            pushStateToJS()
            return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            startARIfNeeded()
        case .notDetermined:
            Task {
                let granted = await AVCaptureDevice.requestAccess(for: .video)
                if granted {
                    self.startARIfNeeded()
                } else {
                    self.statusText = "Enable Camera access in Settings for two-iPhone AR tracking."
                    self.pushStateToJS()
                }
            }
        default:
            statusText = "Enable Camera access in Settings for two-iPhone AR tracking."
            pushStateToJS()
        }
    }

    private func startARIfNeeded() {
        guard arActiveRequested, arSession == nil, UIApplication.shared.applicationState != .background else { return }
        configureAudioSession()
        let config = ARWorldTrackingConfiguration()
        config.worldAlignment = .gravity
        let session = ARSession()
        session.delegateQueue = .main
        session.delegate = self
        arSession = session
        localLimited = false
        localTrackingNormal = false
        UIApplication.shared.isIdleTimerDisabled = true
        gyro.start()
        session.run(config)
    }

    private func pauseAR() {
        gyro.stop()
        guard let session = arSession else { return }
        session.delegate = nil
        session.pause()
        arSession = nil
        generation += 1
        sendingMugPose = false
        sendingPitcherPose = false
        localTrackingNormal = false
        if role == .mug {
            webView?.evaluateJavaScript("window.cremaDualPose?.('mug','limited')")
        } else if role == .pitcher {
            sendPitcherLimitedPacket()
        }
    }

    @objc private func handleWillResignActive() {
        pauseAR()
    }

    @objc private func handleDidBecomeActive() {
        if arActiveRequested && role != .none {
            ensureCameraAndStartAR()
        }
    }

    // MARK: - Packet Serialization

    private func sendPitcherPosePacket(_ pose: [Float]) {
        guard let session = mcSession, !session.connectedPeers.isEmpty else { return }
        var packet = Data(capacity: 1 + pose.count * 4)
        packet.append(PacketTag.pitcherPose.rawValue)
        for value in pose {
            var bits = value.bitPattern.littleEndian
            withUnsafeBytes(of: &bits) { packet.append(contentsOf: $0) }
        }
        try? session.send(packet, toPeers: session.connectedPeers, with: .unreliable)
    }

    private func sendPitcherLimitedPacket() {
        guard let session = mcSession, !session.connectedPeers.isEmpty else { return }
        let packet = Data([PacketTag.pitcherLimited.rawValue])
        try? session.send(packet, toPeers: session.connectedPeers, with: .reliable)
    }

    private func sendHudFromMug(_ dict: [String: Any]) {
        guard role == .mug, let session = mcSession, !session.connectedPeers.isEmpty else { return }
        let state = PitcherHudState(
            levelName: dict["levelName"] as? String ?? "Latte Art Throwdown",
            tracking: dict["tracking"] as? String ?? "ready",
            heightCm: (dict["heightCm"] as? NSNumber)?.doubleValue ?? 10.0,
            flow: (dict["flow"] as? NSNumber)?.doubleValue ?? 0.0,
            pitchDeg: (dict["pitchDeg"] as? NSNumber)?.intValue ?? 0,
            cx: (dict["cx"] as? NSNumber)?.doubleValue ?? 0.0,
            cy: (dict["cy"] as? NSNumber)?.doubleValue ?? 0.0,
            fillPct: (dict["fillPct"] as? NSNumber)?.intValue ?? 36,
            mugTiltDeg: (dict["mugTiltDeg"] as? NSNumber)?.intValue ?? 0,
            maxSafeTiltDeg: (dict["maxSafeTiltDeg"] as? NSNumber)?.intValue ?? 36,
            spilled: (dict["spilled"] as? NSNumber)?.boolValue ?? false,
            canServe: (dict["canServe"] as? NSNumber)?.boolValue ?? false
        )
        guard let encoded = try? JSONEncoder().encode(state) else { return }
        var packet = Data([PacketTag.hud.rawValue])
        packet.append(encoded)
        try? session.send(packet, toPeers: session.connectedPeers, with: .unreliable)
    }

    private func pushStateToJS() {
        let payload: [String: Any] = [
            "role": role.rawValue,
            "connected": isConnected,
            "peerName": connectedPeerName,
            "status": statusText,
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView?.evaluateJavaScript("window.cremaDualState?.(\(json))")
    }

    private func forwardPoseToJS(roleName: String, pose: [Float]) {
        guard let webView else { return }
        let isMug = roleName == "mug"
        if isMug && sendingMugPose { return }
        if !isMug && sendingPitcherPose { return }
        if isMug { sendingMugPose = true } else { sendingPitcherPose = true }
        let token = generation
        webView.evaluateJavaScript("window.cremaDualPose?.('\(roleName)',\(pose))") { [weak self] _, _ in
            guard let self, self.generation == token else { return }
            if isMug { self.sendingMugPose = false } else { self.sendingPitcherPose = false }
        }
    }

    private func handleReceivedPacket(_ data: Data) {
        guard let first = data.first, let tag = PacketTag(rawValue: first) else { return }
        let body = data.dropFirst()
        switch tag {
        case .pitcherPose:
            guard role == .mug, body.count == 36 || body.count == 40 else { return }
            let count = body.count / 4
            var pose = [Float](repeating: 0, count: count)
            body.withUnsafeBytes { raw in
                for i in 0..<count {
                    let bits = raw.loadUnaligned(fromByteOffset: i * 4, as: UInt32.self)
                    pose[i] = Float(bitPattern: UInt32(littleEndian: bits))
                }
            }
            guard pose.allSatisfy({ $0.isFinite }) else { return }
            forwardPoseToJS(roleName: "pitcher", pose: pose)
        case .pitcherLimited:
            if role == .mug {
                webView?.evaluateJavaScript("window.cremaDualPose?.('pitcher','limited')")
            }
        case .command:
            guard role == .mug,
                  let obj = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
                  let cmd = obj["cmd"] as? String else { return }
            if ["sync", "reset", "serve"].contains(cmd) {
                webView?.evaluateJavaScript("window.cremaDualCommand?.('\(cmd)')")
            }
        case .hud:
            guard role == .pitcher, let next = try? JSONDecoder().decode(PitcherHudState.self, from: body) else { return }
            let inFoamZone = next.tracking == "tracking" && next.heightCm <= 2.5
            if inFoamZone != wasInFoamZone {
                wasInFoamZone = inFoamZone
                if inFoamZone {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
            }
            if next.spilled && !wasSpilled {
                UINotificationFeedbackGenerator().notificationOccurred(.error)
            }
            wasSpilled = next.spilled
            hud = next
        }
    }
}

// MARK: - ARSessionDelegate

extension DualCoordinator: @preconcurrency ARSessionDelegate {
    func session(_ session: ARSession, didFailWithError error: Error) {
        guard session === arSession else { return }
        localTrackingNormal = false
        pauseAR()
    }

    func sessionWasInterrupted(_ session: ARSession) {
        guard session === arSession else { return }
        localTrackingNormal = false
        if role == .mug {
            webView?.evaluateJavaScript("window.cremaDualPose?.('mug','limited')")
        } else if role == .pitcher {
            sendPitcherLimitedPacket()
        }
    }

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        guard session === arSession else { return }
        if case .notAvailable = frame.camera.trackingState {
            if !localLimited {
                localLimited = true
                localTrackingNormal = false
                if role == .mug {
                    webView?.evaluateJavaScript("window.cremaDualPose?.('mug','limited')")
                } else if role == .pitcher {
                    sendPitcherLimitedPacket()
                }
            }
            return
        }
        localLimited = false
        localTrackingNormal = true
        // Portrait locked: ARCamera +Y is screen right (c.1), -X is screen top (-c.0).
        // Shift 3D anchor 6.5 cm down from the rear camera lens to the center-of-hand pivot
        // so wrist tilt (pitcher pour or mug tilt) rotates cleanly in place.
        let c = frame.camera.transform.columns
        let pivotOffset: Float = 0.065
        let px = c.3.x + c.0.x * pivotOffset
        let py = c.3.y + c.0.y * pivotOffset
        let pz = c.3.z + c.0.z * pivotOffset
        var pose: [Float] = [px, py, pz, c.1.x, c.1.y, c.1.z, -c.0.x, -c.0.y, -c.0.z]
        if role == .pitcher, let gyroPitch = gyro.samplePitchDeg() {
            pose.append(gyroPitch)
        }
        guard pose.allSatisfy({ $0.isFinite }) else { return }
        if role == .mug {
            forwardPoseToJS(roleName: "mug", pose: pose)
        } else if role == .pitcher {
            sendPitcherPosePacket(pose)
        }
    }
}

// MARK: - MultipeerConnectivity Delegates

extension DualCoordinator: MCSessionDelegate, MCNearbyServiceAdvertiserDelegate, MCNearbyServiceBrowserDelegate {
    nonisolated func advertiser(_ advertiser: MCNearbyServiceAdvertiser,
                                didReceiveInvitationFromPeer peerID: MCPeerID,
                                withContext context: Data?,
                                invitationHandler: @escaping (Bool, MCSession?) -> Void) {
        Task { @MainActor in
            guard self.role == .mug, let session = self.mcSession, session.connectedPeers.isEmpty else {
                invitationHandler(false, nil)
                return
            }
            self.statusText = "Connecting to \(peerID.displayName)…"
            self.pushStateToJS()
            invitationHandler(true, session)
        }
    }

    nonisolated func advertiser(_ advertiser: MCNearbyServiceAdvertiser, didNotStartAdvertisingPeer error: Error) {
        Task { @MainActor in
            self.statusText = "Could not advertise on local network: \(error.localizedDescription)"
            self.pushStateToJS()
        }
    }

    nonisolated func browser(_ browser: MCNearbyServiceBrowser,
                             foundPeer peerID: MCPeerID,
                             withDiscoveryInfo info: [String: String]?) {
        Task { @MainActor in
            guard self.role == .pitcher, let session = self.mcSession, session.connectedPeers.isEmpty else { return }
            self.statusText = "Found \(peerID.displayName) — connecting…"
            browser.invitePeer(peerID, to: session, withContext: nil, timeout: 12)
        }
    }

    nonisolated func browser(_ browser: MCNearbyServiceBrowser, lostPeer peerID: MCPeerID) {
        Task { @MainActor in
            if self.role == .pitcher && !self.isConnected {
                self.statusText = "Searching for Mug iPhone…"
            }
        }
    }

    nonisolated func browser(_ browser: MCNearbyServiceBrowser, didNotStartBrowsingForPeers error: Error) {
        Task { @MainActor in
            self.statusText = "Could not browse local network: \(error.localizedDescription)"
        }
    }

    nonisolated func session(_ session: MCSession, peer peerID: MCPeerID, didChange state: MCSessionState) {
        Task { @MainActor in
            guard session === self.mcSession else { return }
            switch state {
            case .connected:
                self.isConnected = true
                self.connectedPeerName = peerID.displayName
                self.statusText = "Connected to \(peerID.displayName)"
                if self.role == .mug {
                    self.advertiser?.stopAdvertisingPeer()
                } else if self.role == .pitcher {
                    self.browser?.stopBrowsingForPeers()
                }
                self.pushStateToJS()
            case .connecting:
                self.statusText = "Connecting to \(peerID.displayName)…"
                self.pushStateToJS()
            case .notConnected:
                self.isConnected = false
                self.connectedPeerName = ""
                if self.role == .mug {
                    self.webView?.evaluateJavaScript("window.cremaDualPose?.('pitcher','limited')")
                    self.statusText = "Pitcher disconnected. Waiting for Pitcher iPhone…"
                    self.advertiser?.startAdvertisingPeer()
                } else if self.role == .pitcher {
                    self.statusText = "Disconnected. Searching for Mug iPhone…"
                    self.browser?.stopBrowsingForPeers()
                    self.browser?.startBrowsingForPeers()
                }
                self.pushStateToJS()
            @unknown default:
                break
            }
        }
    }

    nonisolated func session(_ session: MCSession, didReceive data: Data, fromPeer peerID: MCPeerID) {
        Task { @MainActor in
            guard session === self.mcSession else { return }
            self.handleReceivedPacket(data)
        }
    }

    nonisolated func session(_ session: MCSession, didReceive stream: InputStream, withName streamName: String, fromPeer peerID: MCPeerID) {}
    nonisolated func session(_ session: MCSession, didStartReceivingResourceWithName resourceName: String, fromPeer peerID: MCPeerID, with progress: Progress) {}
    nonisolated func session(_ session: MCSession, didFinishReceivingResourceWithName resourceName: String, fromPeer peerID: MCPeerID, at localURL: URL?, withError error: Error?) {}
}

// MARK: - Native SwiftUI Pitcher Controller HUD

struct PitcherControllerView: View {
    @ObservedObject var dual: DualCoordinator

    private var inFoamZone: Bool { dual.hud.heightCm <= 2.5 }
    private var tiltWarn: Bool { dual.hud.mugTiltDeg >= max(0, dual.hud.maxSafeTiltDeg - 4) }

    private var statusMessage: String {
        if !dual.isConnected { return dual.statusText.isEmpty ? "Searching for Mug iPhone…" : dual.statusText }
        if !dual.localTrackingNormal { return "Move slowly over a well-lit surface to lock ARKit." }
        if dual.hud.spilled { return "Spilled! Tap Fresh Shot to pour again." }
        switch dual.hud.tracking {
        case "ready": return "Hold ~10 cm above the Mug phone and tap Set Center."
        case "outside": return "Outside mug rim — move spout back over the cup."
        case "tracking": return inFoamZone ? "Foam zone — glide & wiggle to draw!" : "High pour — lower closer to float white foam."
        default: return "Open a level on the Mug iPhone, then tap Set Center."
        }
    }

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(red: 0.13, green: 0.08, blue: 0.06), Color(red: 0.08, green: 0.05, blue: 0.04)],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()

            VStack(spacing: 18) {
                // Header
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("PITCHER CONTROLLER")
                            .font(.caption.weight(.bold))
                            .tracking(1.4)
                            .foregroundColor(Color(red: 0.85, green: 0.72, blue: 0.56))
                        Text(dual.isConnected ? dual.hud.levelName : "Pairing…")
                            .font(.title2.weight(.bold))
                            .foregroundColor(.white)
                    }
                    Spacer()
                    Button("Solo") { dual.disconnect() }
                        .font(.subheadline.weight(.semibold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color.white.opacity(0.14), in: Capsule())
                }

                // Connection & tracking pill
                HStack(spacing: 8) {
                    Circle()
                        .fill(dual.isConnected && dual.localTrackingNormal ? Color.green : Color.orange)
                        .frame(width: 9, height: 9)
                    Text(dual.isConnected ? "Mug: \(dual.connectedPeerName)" : "Looking for Mug iPhone…")
                        .font(.footnote.weight(.semibold))
                        .foregroundColor(.white.opacity(0.9))
                    Spacer()
                    Text("\(dual.hud.fillPct)% full")
                        .font(.footnote.monospacedDigit().weight(.bold))
                        .foregroundColor(Color(red: 0.96, green: 0.84, blue: 0.68))
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 14))

                // Cup Aim Radar
                ZStack {
                    Circle()
                        .fill(Color(red: 0.36, green: 0.21, blue: 0.12).opacity(0.55))
                        .overlay(Circle().stroke(Color(red: 0.94, green: 0.87, blue: 0.76), lineWidth: 4))
                        .frame(width: 170, height: 170)

                    Circle()
                        .stroke(Color.white.opacity(0.18), style: StrokeStyle(lineWidth: 1, dash: [4, 4]))
                        .frame(width: 85, height: 85)

                    Circle()
                        .fill(dual.hud.tracking == "outside" ? Color.red : (inFoamZone ? Color.white : Color(red: 0.96, green: 0.75, blue: 0.42)))
                        .frame(width: 18, height: 18)
                        .shadow(color: .black.opacity(0.45), radius: 4)
                        .offset(
                            x: max(-74, min(74, dual.hud.cx * 74)),
                            y: max(-74, min(74, dual.hud.cy * 74))
                        )
                        .animation(.linear(duration: 0.05), value: dual.hud.cx)
                        .animation(.linear(duration: 0.05), value: dual.hud.cy)
                }
                .padding(.vertical, 4)

                // Height & Flow Gauges
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("CLEARANCE")
                            .font(.caption2.weight(.bold))
                            .foregroundColor(.white.opacity(0.65))
                        Text(String(format: "%.1f cm", dual.hud.heightCm))
                            .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
                            .foregroundColor(inFoamZone ? Color(red: 0.45, green: 0.92, blue: 0.80) : .white)
                        Text(inFoamZone ? "Floating foam" : "High dive / cut")
                            .font(.caption.weight(.medium))
                            .foregroundColor(.white.opacity(0.75))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14)
                    .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))

                    VStack(alignment: .leading, spacing: 6) {
                        Text("POUR FLOW")
                            .font(.caption2.weight(.bold))
                            .foregroundColor(.white.opacity(0.65))
                        Text("\(Int(round(dual.hud.flow * 100)))%")
                            .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
                            .foregroundColor(.white)
                        GeometryReader { geo in
                            ZStack(alignment: .leading) {
                                Capsule().fill(Color.white.opacity(0.14))
                                Capsule()
                                    .fill(Color(red: 0.95, green: 0.84, blue: 0.66))
                                    .frame(width: geo.size.width * max(0, min(1, dual.hud.flow)))
                            }
                        }
                        .frame(height: 8)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14)
                    .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))
                }

                // Mug Tilt Guard
                HStack {
                    Text(tiltWarn ? "LEVEL THE MUG!" : "Mug Tilt")
                        .font(.footnote.weight(.bold))
                        .foregroundColor(tiltWarn ? .white : .white.opacity(0.8))
                    Spacer()
                    Text("\(dual.hud.mugTiltDeg)° / \(dual.hud.maxSafeTiltDeg)° safe")
                        .font(.footnote.monospacedDigit().weight(.semibold))
                        .foregroundColor(.white)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(
                    (tiltWarn ? Color(red: 0.85, green: 0.28, blue: 0.22) : Color.white.opacity(0.08)),
                    in: RoundedRectangle(cornerRadius: 14)
                )

                Text(statusMessage)
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .foregroundColor(.white.opacity(0.82))
                    .padding(.horizontal, 8)

                Spacer(minLength: 4)

                // Big Thumb Actions
                VStack(spacing: 10) {
                    Button {
                        dual.sendCommand("sync")
                    } label: {
                        Text("Set Center / Sync Both")
                            .font(.headline.weight(.bold))
                            .foregroundColor(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 16)
                            .background(Color(red: 0.14, green: 0.44, blue: 0.39), in: RoundedRectangle(cornerRadius: 16))
                    }
                    .disabled(!dual.isConnected)
                    .opacity(dual.isConnected ? 1 : 0.45)

                    HStack(spacing: 10) {
                        Button {
                            dual.sendCommand("reset")
                        } label: {
                            Text("Fresh Shot")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(Color.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14))
                        }
                        .disabled(!dual.isConnected)
                        .opacity(dual.isConnected ? 1 : 0.45)

                        Button {
                            dual.sendCommand("serve")
                        } label: {
                            Text("Serve Latte ✓")
                                .font(.subheadline.weight(.bold))
                                .foregroundColor(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(
                                    dual.hud.canServe ? Color(red: 0.82, green: 0.56, blue: 0.24) : Color.white.opacity(0.12),
                                    in: RoundedRectangle(cornerRadius: 14)
                                )
                        }
                        .disabled(!dual.isConnected || !dual.hud.canServe)
                        .opacity(dual.isConnected && dual.hud.canServe ? 1 : 0.45)
                    }
                }
            }
            .padding(20)
        }
    }
}
