package space.manus.study.gatekeeper

import android.Manifest
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream

class SystemGatekeeperModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("SystemGatekeeper")

    AsyncFunction("getPermissionStatus") {
      val context = ctx
      mapOf(
        "accessibility" to isAccessibilityEnabled(context),
        "usageAccess" to GatekeeperUsageStats.hasUsageAccess(context),
        "overlay" to GatekeeperOverlayController.canDrawOverlay(context),
        "batteryOptimizationExempt" to isBatteryOptimizationExempt(context),
        "notifications" to areNotificationsGranted(context),
        "deviceAdmin" to isDeviceAdminActive(context)
      )
    }

    AsyncFunction("openPermissionSettings") { target: String ->
      val context = ctx
      val intent = when (target) {
        "accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
        "usageAccess" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        "overlay" -> Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${context.packageName}")
        )
        "batteryOptimization" -> Intent(
          Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          Uri.parse("package:${context.packageName}")
        )
        "notifications" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
          }
        } else {
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:${context.packageName}")
          }
        }
        "deviceAdmin" -> {
          val adminComponent = ComponentName(context, GatekeeperDeviceAdminReceiver::class.java)
          Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
            putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent)
            putExtra(
              DevicePolicyManager.EXTRA_ADD_EXPLANATION,
              "Optional uninstall friction for THE SYSTEM. No wipe/password/lock policies are requested."
            )
          }
        }
        "disableDeviceAdmin" -> {
          return@AsyncFunction try {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
            val adminComponent = ComponentName(context, GatekeeperDeviceAdminReceiver::class.java)
            if (dpm != null && dpm.isAdminActive(adminComponent)) {
              dpm.removeActiveAdmin(adminComponent)
            }
            true
          } catch (_: Throwable) {
            false
          }
        }
        "appDetails" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
          data = Uri.parse("package:${context.packageName}")
        }
        else -> return@AsyncFunction false
      }

      try {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
      } catch (_: Throwable) {
        // Fallback to general app settings / battery list if OEM blocks direct intent.
        try {
          val fallback = if (target == "batteryOptimization") {
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
          } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
              data = Uri.parse("package:${context.packageName}")
            }
          }
          fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          context.startActivity(fallback)
          true
        } catch (_: Throwable) {
          false
        }
      }
    }

    AsyncFunction("getInstalledLaunchableApps") {
      val context = ctx
      val pm = context.packageManager
      val mainIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.queryIntentActivities(mainIntent, PackageManager.ResolveInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentActivities(mainIntent, 0)
      }

      val defaultSafe = GatekeeperPolicy.getDefaultAllowlistPackages(context)
      val usageMap = GatekeeperUsageStats.getTodayUsageMinutesMap(
        context,
        resolved.mapNotNull { it.activityInfo?.packageName }.distinct(),
        System.currentTimeMillis()
      )

      val seen = mutableSetOf<String>()
      val apps = mutableListOf<Map<String, Any>>()
      for (info in resolved) {
        val pkg = info.activityInfo?.packageName?.trim().orEmpty()
        if (pkg.isEmpty() || pkg.equals(context.packageName, ignoreCase = true)) continue
        if (!seen.add(pkg.lowercase())) continue

        val label = try {
          info.loadLabel(pm)?.toString()?.trim().orEmpty().ifEmpty { pkg }
        } catch (_: Throwable) {
          pkg
        }
        val iconBase64 = try {
          drawableToBase64(info.loadIcon(pm))
        } catch (_: Throwable) {
          ""
        }

        apps.add(
          mapOf(
            "packageName" to pkg,
            "label" to label,
            "iconBase64" to iconBase64,
            "isDefaultSafe" to defaultSafe.contains(pkg.lowercase()),
            "usageTodayMinutes" to (usageMap[pkg] ?: 0)
          )
        )
      }

      apps.sortedWith(compareBy<Map<String, Any>>({ (it["label"] as String).lowercase() }))
    }

    AsyncFunction("getDefaultAllowlistPackages") {
      GatekeeperPolicy.getDefaultAllowlistPackages(ctx).toList().sorted()
    }

    AsyncFunction("getTodayUsageMinutes") { packageNames: List<String> ->
      GatekeeperUsageStats.getTodayUsageMinutesMap(ctx, packageNames, System.currentTimeMillis())
    }

    AsyncFunction("syncPolicyToNative") { payloadJson: String ->
      GatekeeperStore.savePolicyJson(ctx, payloadJson)
    }

    AsyncFunction("consumeNativeEvents") {
      GatekeeperStore.consumeEvents(ctx)
    }

    AsyncFunction("consumePendingPassRequest") {
      val req = GatekeeperStore.consumePendingPassRequest(ctx) ?: return@AsyncFunction null
      mapOf(
        "packageName" to req.packageName,
        "appLabel" to req.appLabel,
        "timestampMs" to req.timestampMs.toDouble()
      )
    }

    AsyncFunction("testShowLockScreen") { packageName: String, appLabel: String ->
      val context = ctx
      val intent = Intent(context, GatekeeperLockActivity::class.java).apply {
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_CLEAR_TOP or
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        )
        putExtra(GatekeeperLockActivity.EXTRA_PACKAGE_NAME, packageName)
        putExtra(GatekeeperLockActivity.EXTRA_APP_LABEL, appLabel)
        putExtra(GatekeeperLockActivity.EXTRA_REASON, "blocklist_limit")
        putExtra(
          GatekeeperLockActivity.EXTRA_USAGE_MINUTES,
          GatekeeperUsageStats.getTodayUsageMinutesForPackage(
            context,
            packageName,
            System.currentTimeMillis()
          )
        )
        putExtra(GatekeeperLockActivity.EXTRA_LIMIT_MINUTES, 15)
      }
      try {
        context.startActivity(intent)
        true
      } catch (_: Throwable) {
        false
      }
    }

    AsyncFunction("getNativeDiagnostics") {
      val context = ctx
      mapOf(
        "serviceConnected" to (GatekeeperStore.isServiceConnected(context) || isAccessibilityEnabled(context)),
        "lastEnforcedPackage" to GatekeeperStore.getLastEnforcedPackage(context),
        "lastEnforcedAt" to GatekeeperStore.getLastEnforcedAt(context).toDouble(),
        "pendingEventsCount" to GatekeeperStore.getPendingEventsCount(context),
        "hasOverlayPermission" to GatekeeperOverlayController.canDrawOverlay(context),
        "hasUsageAccess" to GatekeeperUsageStats.hasUsageAccess(context),
        "deviceAdminActive" to isDeviceAdminActive(context)
      )
    }
  }

  private fun isAccessibilityEnabled(context: Context): Boolean {
    return try {
      val enabled = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: return false
      val target = ComponentName(context, GatekeeperAccessibilityService::class.java)
      val flatFull = target.flattenToString()
      val flatShort = target.flattenToShortString()
      enabled.split(':').any {
        it.equals(flatFull, ignoreCase = true) || it.equals(flatShort, ignoreCase = true)
      }
    } catch (_: Throwable) {
      false
    }
  }

  private fun isBatteryOptimizationExempt(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
    return try {
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
      pm.isIgnoringBatteryOptimizations(context.packageName)
    } catch (_: Throwable) {
      false
    }
  }

  private fun areNotificationsGranted(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
    return ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.POST_NOTIFICATIONS
    ) == PackageManager.PERMISSION_GRANTED
  }

  private fun isDeviceAdminActive(context: Context): Boolean {
    return try {
      val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as? DevicePolicyManager
        ?: return false
      val admin = ComponentName(context, GatekeeperDeviceAdminReceiver::class.java)
      dpm.isAdminActive(admin)
    } catch (_: Throwable) {
      false
    }
  }

  private fun drawableToBase64(drawable: Drawable): String {
    val size = 72
    val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null) {
      Bitmap.createScaledBitmap(drawable.bitmap, size, size, true)
    } else {
      val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bmp)
      drawable.setBounds(0, 0, canvas.width, canvas.height)
      drawable.draw(canvas)
      bmp
    }
    val out = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.PNG, 85, out)
    return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  }
}
