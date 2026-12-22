# Device gates for the Lens and Rift opening (#30, E2.R3, E2.R4)

The Rift opening anchors to a detected surface in AR only when every gate passes. Failing any gate drops to the 2D overlay (`overlay_2d`) with the same primary action and zero dead ends. Source of truth: `apps/mobile/src/lens/gates.ts`, `apps/mobile/src/lens/anchor.ts`, `apps/mobile/src/lens/nativeAr.ts`, and `apps/mobile/modules/rift-ar/` (`RiftArModule.swift` for ARKit, `RiftArModule.kt` for ARCore).

| Gate | Input | Native signal (iOS / Android) | AR allowed | Falls back to 2D overlay when | User-facing reason | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Camera permission | `cameraGranted` | `AVCaptureDevice.authorizationStatus` / `Manifest.permission.CAMERA` | `true` (or omitted) | `false` | `Camera is off` | Active |
| AR capability | `arSupported` | `ARWorldTrackingConfiguration.isSupported` / `ArCoreApk.checkAvailability` | `true` (or omitted) | `false` (no ARKit / ARCore) | `AR is not supported on this phone` | Active |
| Frame latency | `frameMs` | EMA of `ARFrame.timestamp` / ARCore `frame.timestamp` merged with `SceneFrameReport.avgFrameMs` | `<= 50 ms` (~20 fps) | `> 50 ms`, `NaN`, or missing | `The camera is running slow` | Starting limit; awaiting physical iOS/Android calibration (#251) |
| Battery | `battery`, `charging` | `UIDevice.batteryLevel` + `batteryState` / `BatteryManager` | `charging` or `>= 0.20` | Not charging and `< 0.20` or missing | `The battery is low` | Starting limit; awaiting physical iOS/Android calibration (#251) |
| Thermal state | `thermal` | `ProcessInfo.thermalState` / `PowerManager.currentThermalStatus` (normalized via `normalizeThermal`) | `nominal` or `fair` | `serious`, `critical`, or unknown | `The phone is hot` | Active |
| Plane tracking | `PlaneHit.confidence`, pose | `ARPlaneAnchor` / ARCore `Plane` via `createNativeArTracker` | `confidence >= 0.5` and finite pose/screen | Tracker returns `null`, throws, low confidence, or non-finite values | `Surface tracking lost` | Active |
| Surface lock | `surface`, `tracker` | Detected surface + tracker | Detected surface + tracker | No surface detected or no tracker wired | `No surface locked` | Active |

## On-device calibration status

The `50 ms` frame latency and `0.20` battery thresholds are starting limits, not yet calibrated on physical hardware (no physical iPhone or Android device was attached during #251). Before GA, run a 3-minute Lens session on low/mid Android and iPhone test devices and record p95 `frameMs`, thermal escalation time, and battery drain per 10 minutes here to adjust the starting limits if measured values differ.

## Non-AR and camera-denied flow

- **Non-AR phones** (`arSupported: false` or degraded frame/battery/heat): render the Rift opening as a centred 2D overlay (`x: 0.5, y: 0.45`) over the redacted camera preview and proceed to `RiftWindow`.
- **Camera denied** (`cameraGranted: false`): skip AR tracking completely, render the 2D overlay from the quest catalogue, and proceed to `RiftWindow` with the same primary action.
- **Reduced motion**: AR anchors keep their surface coordinates without continuous tracking motion (`followTracking: false`).

## Where each gate is read

`apps/mobile/src/lens/arRuntime.ts` builds the production tracker and reader. Camera permission comes from the camera permission port. The AR fields come from the `RiftAr` native module (`nativeAr.ts`), so a missing module never reads as "camera denied".

| Build state | Tracker | `arSupported` | Mode |
| --- | --- | --- | --- |
| `RiftAr` bridge present | Native ARKit / ARCore | From bridge telemetry | AR if all gates pass |
| Bridge absent, not replay | Finds nothing | `false` | 2D overlay (`AR is not supported on this phone`) |
| Bridge absent, replay mode | Replay tracker | `true` | AR (fake plane, for demos only) |
| Bridge throws | Finds nothing | `false` | 2D overlay, never an error screen |

## Device matrix (expected mode)

| Device | Expected mode |
| --- | --- |
| iPhone with ARKit, camera granted | AR |
| ARCore-certified Android, camera granted | AR |
| Android without ARCore | 2D overlay |
| Any phone, camera denied | 2D overlay from the quest catalogue |

The usability script (Lens ready, `Open a Rift here`, `RiftWindow`) is the same on all rows; `test/mobile/ar-runtime.test.mjs` runs it on five profiles. Not verified on a device: the `RiftAr` native module is not in the repo yet (#13), and the 50 ms frame and 20% battery limits stay provisional until then.
