package space.manus.study.gatekeeper

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.AlarmClock
import android.provider.MediaStore
import android.provider.Telephony
import android.telecom.TelecomManager
import android.view.inputmethod.InputMethodManager

data class GatekeeperEvaluation(
  val blocked: Boolean,
  val reason: String,
  val appLabel: String,
  val usageTodayMinutes: Int,
  val limitMinutes: Int,
  val passExpiresAt: Long?,
  val manualLockUntil: Long?
)

/**
 * Deterministic foreground access evaluator mirroring `lib/gatekeeper-rules.ts`.
 * Emergency calls, default dialer/SMS, home launchers, keyboards, system UI,
 * Settings, and THE SYSTEM itself are ALWAYS exempt so the user is never trapped.
 */
object GatekeeperPolicy {
  private val staticEmergencyPackages = setOf(
    "com.android.systemui",
    "com.android.incallui",
    "com.google.android.dialer",
    "com.android.dialer",
    "com.android.phone",
    "com.android.server.telecom",
    "com.android.emergency",
    "com.coloros.emergency",
    "com.oplus.sos",
    "com.android.settings",
    "com.google.android.permissioncontroller",
    "com.android.permissioncontroller",
    "com.oplus.safecenter",
    "com.coloros.safecenter",
    "com.android.packageinstaller",
    "com.google.android.packageinstaller"
  )

  private val staticSafeAllowlist = setOf(
    "com.google.android.apps.messaging",
    "com.android.mms",
    "com.google.android.deskclock",
    "com.android.deskclock",
    "com.coloros.alarmclock",
    "com.oneplus.deskclock",
    "com.google.android.apps.maps",
    "com.android.camera",
    "com.android.camera2",
    "com.oplus.camera",
    "com.coloros.camera",
    "com.google.android.apps.authenticator2",
    "com.authy.authy",
    "com.azure.authenticator",
    "com.bitwarden.authenticator",
    "com.x8bit.bitwarden",
    "com.keepassdroid",
    "keepass2android.keepass2android"
  )

  fun getAlwaysAllowedPackages(context: Context): Set<String> {
    val allowed = mutableSetOf<String>()
    allowed.add(context.packageName.lowercase())
    allowed.addAll(staticEmergencyPackages)

    try {
      val telecom = context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
      telecom?.defaultDialerPackage?.lowercase()?.let { allowed.add(it) }
    } catch (_: Throwable) {}

    try {
      Telephony.Sms.getDefaultSmsPackage(context)?.lowercase()?.let { allowed.add(it) }
    } catch (_: Throwable) {}

    try {
      val pm = context.packageManager
      val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      val launchers = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.queryIntentActivities(homeIntent, PackageManager.ResolveInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentActivities(homeIntent, 0)
      }
      for (info in launchers) {
        info.activityInfo?.packageName?.lowercase()?.let { allowed.add(it) }
      }
    } catch (_: Throwable) {}

    try {
      val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
      imm?.enabledInputMethodList?.forEach {
        it.packageName?.lowercase()?.let { pkg -> allowed.add(pkg) }
      }
    } catch (_: Throwable) {}

    return allowed
  }

  fun getDefaultAllowlistPackages(context: Context): Set<String> {
    val safe = mutableSetOf<String>()
    safe.addAll(getAlwaysAllowedPackages(context))
    safe.addAll(staticSafeAllowlist)

    val pm = context.packageManager
    val safeIntents = listOf(
      Intent(Intent.ACTION_DIAL),
      Intent(AlarmClock.ACTION_SHOW_ALARMS),
      Intent(AlarmClock.ACTION_SET_ALARM),
      Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA),
      Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0"))
    )
    for (intent in safeIntents) {
      try {
        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0))
        } else {
          @Suppress("DEPRECATION")
          pm.queryIntentActivities(intent, 0)
        }
        for (info in resolved) {
          info.activityInfo?.packageName?.lowercase()?.let { safe.add(it) }
        }
      } catch (_: Throwable) {}
    }

    return safe
  }

  fun resolveAppLabel(context: Context, packageName: String, policy: GatekeeperPolicySnapshot): String {
    policy.blocklist.firstOrNull { it.packageName.equals(packageName, ignoreCase = true) }?.let {
      return it.label
    }
    return try {
      val pm = context.packageManager
      val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        pm.getApplicationInfo(packageName, 0)
      }
      pm.getApplicationLabel(appInfo).toString().ifBlank { packageName }
    } catch (_: Throwable) {
      packageName
    }
  }

  fun evaluateForegroundPackage(
    context: Context,
    packageName: String,
    nowMs: Long
  ): GatekeeperEvaluation {
    val cleanPkg = packageName.trim().lowercase()
    val policy = GatekeeperStore.getPolicy(context)
    val label = resolveAppLabel(context, packageName, policy)

    if (cleanPkg.isEmpty() || getAlwaysAllowedPackages(context).contains(cleanPkg)) {
      return GatekeeperEvaluation(false, "safety_exempt", label, 0, 0, null, null)
    }

    val emergencyExpiry = GatekeeperStore.getEmergencyPassExpiry(context, cleanPkg, nowMs)
    if (emergencyExpiry != null && emergencyExpiry > nowMs) {
      return GatekeeperEvaluation(false, "emergency_pass", label, 0, 0, emergencyExpiry, null)
    }

    val activePass = policy.activePasses[cleanPkg]
    if (activePass != null && activePass.expiresAt > nowMs) {
      return GatekeeperEvaluation(false, "active_pass", label, 0, 0, activePass.expiresAt, null)
    }

    val manualLock = policy.manualLocks[cleanPkg]
    if (manualLock != null && manualLock.lockedUntil > nowMs) {
      val usage = GatekeeperUsageStats.getTodayUsageMinutesForPackage(
        context,
        packageName,
        nowMs,
        policy.usageCacheTtlMs
      )
      return GatekeeperEvaluation(true, "manual_lock", label, usage, 0, null, manualLock.lockedUntil)
    }

    if (policy.mode == "off") {
      return GatekeeperEvaluation(false, "mode_off", label, 0, 0, null, null)
    }

    if (policy.mode == "allowlist") {
      if (policy.allowlistOnlyDuringGate && !policy.isGateActive) {
        return GatekeeperEvaluation(false, "allowed", label, 0, 0, null, null)
      }
      val safeDefaults = getDefaultAllowlistPackages(context)
      if (policy.allowlist.contains(cleanPkg) || safeDefaults.contains(cleanPkg)) {
        return GatekeeperEvaluation(false, "allowed", label, 0, 0, null, null)
      }
      val usage = GatekeeperUsageStats.getTodayUsageMinutesForPackage(
        context,
        packageName,
        nowMs,
        policy.usageCacheTtlMs
      )
      return GatekeeperEvaluation(true, "allowlist_blocked", label, usage, 0, null, null)
    }

    // blocklist mode
    val entry = policy.blocklist.firstOrNull { it.packageName.equals(cleanPkg, ignoreCase = true) }
      ?: return GatekeeperEvaluation(false, "allowed", label, 0, 0, null, null)

    val usage = GatekeeperUsageStats.getTodayUsageMinutesForPackage(
      context,
      packageName,
      nowMs,
      policy.usageCacheTtlMs
    )

    if (policy.isGateActive && entry.lockDuringGate) {
      return GatekeeperEvaluation(true, "blocklist_gate", entry.label, usage, entry.dailyLimitMinutes, null, null)
    }
    if (entry.dailyLimitMinutes <= 0) {
      return GatekeeperEvaluation(true, "blocklist_always", entry.label, usage, 0, null, null)
    }
    if (usage >= entry.dailyLimitMinutes) {
      return GatekeeperEvaluation(true, "blocklist_limit", entry.label, usage, entry.dailyLimitMinutes, null, null)
    }

    return GatekeeperEvaluation(false, "allowed", entry.label, usage, entry.dailyLimitMinutes, null, null)
  }
}
