package space.manus.study.gatekeeper

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent

/**
 * Lightweight, strictly event-driven AccessibilityService.
 * Listens ONLY to TYPE_WINDOW_STATE_CHANGED — zero polling loops, zero screen-text scraping.
 */
class GatekeeperAccessibilityService : AccessibilityService() {
  private var lastHandledPackage: String = ""
  private var lastHandledAtMs: Long = 0L

  override fun onServiceConnected() {
    super.onServiceConnected()
    GatekeeperStore.setServiceConnected(this, true)
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
      return
    }
    val pkg = event.packageName?.toString()?.trim().orEmpty()
    if (pkg.isEmpty()) return

    // Never interfere with THE SYSTEM itself or our own lock activity.
    if (pkg.equals(packageName, ignoreCase = true)) {
      GatekeeperOverlayController.dismiss(this)
      return
    }

    val cls = event.className?.toString().orEmpty()
    if (cls.contains("Toast", ignoreCase = true) || cls.contains("SoftInput", ignoreCase = true)) {
      return
    }

    val nowMs = System.currentTimeMillis()
    val policy = GatekeeperStore.getPolicy(this)
    if (pkg.equals(lastHandledPackage, ignoreCase = true) &&
      (nowMs - lastHandledAtMs) < policy.enforcementDebounceMs
    ) {
      return
    }

    val eval = GatekeeperPolicy.evaluateForegroundPackage(this, pkg, nowMs)
    if (!eval.blocked) {
      return
    }

    lastHandledPackage = pkg
    lastHandledAtMs = nowMs
    GatekeeperStore.recordEnforced(this, pkg, nowMs)
    GatekeeperStore.enqueueEvent(this, "checkin", pkg, nowMs)

    // Launch native Lock Activity immediately.
    try {
      val lockIntent = Intent(this, GatekeeperLockActivity::class.java).apply {
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_CLEAR_TOP or
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        )
        putExtra(GatekeeperLockActivity.EXTRA_PACKAGE_NAME, pkg)
        putExtra(GatekeeperLockActivity.EXTRA_APP_LABEL, eval.appLabel)
        putExtra(GatekeeperLockActivity.EXTRA_REASON, eval.reason)
        putExtra(GatekeeperLockActivity.EXTRA_USAGE_MINUTES, eval.usageTodayMinutes)
        putExtra(GatekeeperLockActivity.EXTRA_LIMIT_MINUTES, eval.limitMinutes)
      }
      startActivity(lockIntent)
    } catch (_: Throwable) {
      // Fall through to overlay shield if OEM ROM blocked background launch.
    }

    // Fallback overlay shield if OEM ROM delayed/blocked Lock Activity launch.
    if (GatekeeperOverlayController.canDrawOverlay(this)) {
      GatekeeperOverlayController.showFallbackIfNotVisible(this, pkg, eval)
    }
  }

  override fun onInterrupt() {
    // Nothing to interrupt — service is stateless and event-driven.
  }

  override fun onUnbind(intent: Intent?): Boolean {
    GatekeeperStore.setServiceConnected(this, false)
    GatekeeperOverlayController.dismiss(this)
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    GatekeeperStore.setServiceConnected(this, false)
    GatekeeperOverlayController.dismiss(this)
    super.onDestroy()
  }
}
