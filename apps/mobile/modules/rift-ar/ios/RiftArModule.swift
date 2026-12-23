import ARKit
import AVFoundation
import ExpoModulesCore
import UIKit

private final class FrameClock: NSObject, ARSessionDelegate {
  private var lastTimestamp: TimeInterval?
  private(set) var avgFrameMs: Double?

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    if let prev = lastTimestamp {
      let dtMs = (frame.timestamp - prev) * 1000.0
      if dtMs > 0 && dtMs < 1000.0 {
        avgFrameMs = avgFrameMs.map { 0.3 * dtMs + 0.7 * $0 } ?? dtMs
      }
    }
    lastTimestamp = frame.timestamp
  }

  func reset() {
    lastTimestamp = nil
    avgFrameMs = nil
  }
}

public final class RiftArModule: Module {
  private var session: ARSession?
  private let clock = FrameClock()

  public func definition() -> ModuleDefinition {
    Name("RiftAr")

    AsyncFunction("locatePlane") { (alignment: String) -> [String: Any]? in
      return self.locatePlane(alignment: alignment)
    }

    AsyncFunction("readTelemetry") { () -> [String: Any] in
      return self.readTelemetry()
    }

    OnDestroy {
      self.session?.pause()
      self.session = nil
      self.clock.reset()
    }
  }

  private func ensureSession() -> ARSession? {
    guard ARWorldTrackingConfiguration.isSupported,
          AVCaptureDevice.authorizationStatus(for: .video) == .authorized else { return nil }
    if let existing = session { return existing }
    let created = ARSession()
    created.delegate = clock
    let config = ARWorldTrackingConfiguration()
    config.planeDetection = [.horizontal, .vertical]
    created.run(config)
    session = created
    return created
  }

  private func locatePlane(alignment: String) -> [String: Any]? {
    guard let frame = ensureSession()?.currentFrame else { return nil }
    let target: ARPlaneAnchor.Alignment = alignment == "vertical" ? .vertical : .horizontal
    let planes = frame.anchors.compactMap { $0 as? ARPlaneAnchor }.filter { $0.alignment == target }
    guard let best = planes.max(by: { planeArea($0) < planeArea($1) }) else { return nil }

    let world4 = best.transform * SIMD4<Float>(best.center.x, best.center.y, best.center.z, 1.0)
    let worldPos = SIMD3<Float>(world4.x, world4.y, world4.z)
    let viewport = mainSync { UIScreen.main.bounds.size }
    guard viewport.width > 0, viewport.height > 0 else { return nil }
    let pt = frame.camera.projectPoint(worldPos, orientation: .portrait, viewportSize: viewport)
    let yaw = Double(atan2(best.transform.columns.0.z, best.transform.columns.0.x))
    let confidence = trackingConfidence(frame.camera.trackingState, area: planeArea(best))

    return [
      "id": best.identifier.uuidString,
      "pose": ["x": Double(worldPos.x), "y": Double(worldPos.y), "z": Double(worldPos.z), "yaw": yaw],
      "screen": ["x": Double(pt.x / viewport.width), "y": Double(pt.y / viewport.height)],
      "confidence": confidence,
    ]
  }

  private func planeArea(_ anchor: ARPlaneAnchor) -> Float {
    if #available(iOS 16.0, *) {
      return anchor.planeExtent.width * anchor.planeExtent.height
    }
    return anchor.extent.x * anchor.extent.z
  }

  private func trackingConfidence(_ state: ARCamera.TrackingState, area: Float) -> Double {
    switch state {
    case .normal: return min(1.0, 0.6 + Double(max(0, area)) * 0.4)
    case .limited: return 0.35
    case .notAvailable: return 0.0
    }
  }

  private func mainSync<T>(_ work: () -> T) -> T {
    Thread.isMainThread ? work() : DispatchQueue.main.sync(execute: work)
  }

  private func readTelemetry() -> [String: Any] {
    let (level, charging, baselineMs) = mainSync { () -> (Double, Bool, Double) in
      UIDevice.current.isBatteryMonitoringEnabled = true
      let state = UIDevice.current.batteryState
      let fps = max(1, UIScreen.main.maximumFramesPerSecond)
      return (Double(UIDevice.current.batteryLevel), state == .charging || state == .full, 1000.0 / Double(fps))
    }
    return [
      "arSupported": ARWorldTrackingConfiguration.isSupported,
      "cameraGranted": AVCaptureDevice.authorizationStatus(for: .video) == .authorized,
      "battery": level >= 0 ? level : -1.0,
      "charging": charging,
      "thermal": ProcessInfo.processInfo.thermalState.rawValue,
      "frameMs": clock.avgFrameMs ?? baselineMs,
    ]
  }
}
