# Device gates for the Lens and Rift opening (#30, E2.R3, E2.R4)

The Rift opening anchors to a detected surface in AR only when every gate passes. Failing any gate drops to the 2D overlay (`overlay_2d`) with the same primary action and zero dead ends. Source of truth: `apps/mobile/src/lens/gates.ts` and `apps/mobile/src/lens/anchor.ts`.

| Gate | Input | AR allowed | Falls back to 2D overlay when | User-facing reason | Status |
| --- | --- | --- | --- | --- | --- |
| Camera permission | `cameraGranted` | `true` (or omitted) | `false` | `Camera is off` | Active |
| AR capability | `arSupported` | `true` (or omitted) | `false` (no ARKit / ARCore) | `AR is not supported on this phone` | Active |
| Frame latency | `frameMs` | `<= 50 ms` (~20 fps) | `> 50 ms`, `NaN`, or missing | `The camera is running slow` | Starting limit; calibrate on low/mid Android and iPhone (#13) |
| Battery | `battery`, `charging` | `charging` or `>= 0.20` | Not charging and `< 0.20` or missing | `The battery is low` | Starting limit; calibrate on device (#13) |
| Thermal state | `thermal` | `nominal` or `fair` | `serious`, `critical`, or unknown | `The phone is hot` | Active |
| Plane tracking | `PlaneHit.confidence`, pose | `confidence >= 0.5` and finite pose/screen | Tracker returns `null`, throws, low confidence, or non-finite values | `Surface tracking lost` | Active |
| Surface lock | `surface`, `tracker` | Detected surface + tracker | No surface detected or no tracker wired | `No surface locked` | Active |

## Non-AR and camera-denied flow

- **Non-AR phones** (`arSupported: false` or degraded frame/battery/heat): render the Rift opening as a centred 2D overlay (`x: 0.5, y: 0.45`) over the redacted camera preview and proceed to `RiftWindow`.
- **Camera denied** (`cameraGranted: false`): skip AR tracking completely, render the 2D overlay from the quest catalogue, and proceed to `RiftWindow` with the same primary action.
- **Reduced motion**: AR anchors keep their surface coordinates without continuous tracking motion (`followTracking: false`).
