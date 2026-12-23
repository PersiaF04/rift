package app.rift.ar

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.opengl.Matrix
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import androidx.core.content.ContextCompat
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Camera
import com.google.ar.core.Config
import com.google.ar.core.Plane
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.atan2
import kotlin.math.max
import kotlin.math.min

class RiftArModule : Module() {
  private var session: Session? = null
  private var lastFrameNs: Long? = null
  private var avgFrameMs: Double? = null

  override fun definition() = ModuleDefinition {
    Name("RiftAr")
    AsyncFunction("locatePlane") { alignment: String -> locatePlane(alignment) }
    AsyncFunction("readTelemetry") { readTelemetry() }
    OnDestroy {
      session?.close()
      session = null
      lastFrameNs = null
      avgFrameMs = null
    }
  }

  private fun ensureSession(ctx: Context): Session? {
    if (!isArSupported(ctx) || !isCameraGranted(ctx)) return null
    session?.let { return it }
    return try {
      Session(ctx).also { s ->
        s.configure(Config(s).apply { planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL })
        s.resume()
        session = s
      }
    } catch (_: Exception) { null }
  }

  private fun locatePlane(alignment: String): Map<String, Any>? {
    val ctx = appContext.reactContext ?: return null
    val active = ensureSession(ctx) ?: return null
    val frame = try { active.update() } catch (_: Exception) { return null }
    recordFrame(frame.timestamp)

    val wantType = if (alignment == "vertical") Plane.Type.VERTICAL else Plane.Type.HORIZONTAL_UPWARD_FACING
    val best = active.getAllTrackables(Plane::class.java)
      .filter { it.trackingState == TrackingState.TRACKING && it.type == wantType }
      .maxByOrNull { it.extentX * it.extentZ } ?: return null

    val pose = best.centerPose
    val screen = projectToScreen(frame.camera, pose.tx(), pose.ty(), pose.tz()) ?: return null
    val yaw = atan2(2.0 * (pose.qw() * pose.qy() + pose.qx() * pose.qz()), 1.0 - 2.0 * (pose.qy() * pose.qy() + pose.qz() * pose.qz()))
    val area = max(0f, best.extentX * best.extentZ)
    val confidence = if (frame.camera.trackingState == TrackingState.TRACKING) min(1.0, 0.6 + area * 0.4) else 0.35

    return mapOf(
      "id" to "arcore-plane-${best.hashCode()}",
      "pose" to mapOf("x" to pose.tx().toDouble(), "y" to pose.ty().toDouble(), "z" to pose.tz().toDouble(), "yaw" to yaw),
      "screen" to screen,
      "confidence" to confidence,
    )
  }

  private fun projectToScreen(camera: Camera, x: Float, y: Float, z: Float): Map<String, Double>? {
    val view = FloatArray(16); val proj = FloatArray(16); val vp = FloatArray(16); val clip = FloatArray(4)
    camera.getViewMatrix(view, 0)
    camera.getProjectionMatrix(proj, 0, 0.1f, 100f)
    Matrix.multiplyMM(vp, 0, proj, 0, view, 0)
    Matrix.multiplyMV(clip, 0, vp, 0, floatArrayOf(x, y, z, 1f), 0)
    if (clip[3] <= 0f) return null
    return mapOf("x" to ((clip[0] / clip[3]) * 0.5 + 0.5).toDouble(), "y" to (0.5 - (clip[1] / clip[3]) * 0.5).toDouble())
  }

  private fun recordFrame(timestampNs: Long) {
    lastFrameNs?.let { prev ->
      val dtMs = (timestampNs - prev) / 1_000_000.0
      if (dtMs > 0.0 && dtMs < 1000.0) avgFrameMs = avgFrameMs?.let { 0.3 * dtMs + 0.7 * it } ?: dtMs
    }
    lastFrameNs = timestampNs
  }

  private fun isArSupported(ctx: Context): Boolean =
    try { ArCoreApk.getInstance().checkAvailability(ctx).isSupported } catch (_: Exception) { false }

  private fun isCameraGranted(ctx: Context): Boolean =
    ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

  private fun thermalName(ctx: Context): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "nominal"
    val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return "critical"
    return when (pm.currentThermalStatus) {
      PowerManager.THERMAL_STATUS_NONE -> "none"
      PowerManager.THERMAL_STATUS_LIGHT -> "light"
      PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
      PowerManager.THERMAL_STATUS_SEVERE -> "severe"
      PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
      PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
      PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
      else -> "critical"
    }
  }

  private fun readTelemetry(): Map<String, Any> {
    val ctx = appContext.reactContext ?: return mapOf(
      "arSupported" to false, "cameraGranted" to false, "battery" to -1.0,
      "charging" to false, "thermal" to "critical", "frameMs" to -1.0,
    )
    val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
    val pct = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
    return mapOf(
      "arSupported" to isArSupported(ctx),
      "cameraGranted" to isCameraGranted(ctx),
      "battery" to if (pct in 0..100) pct / 100.0 else -1.0,
      "charging" to (bm?.isCharging == true),
      "thermal" to thermalName(ctx),
      "frameMs" to (avgFrameMs ?: 33.3),
    )
  }
}
