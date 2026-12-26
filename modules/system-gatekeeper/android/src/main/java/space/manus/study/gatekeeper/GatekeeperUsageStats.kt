package space.manus.study.gatekeeper

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.Process
import java.util.Calendar

/**
 * Computes accurate per-package foreground usage minutes since local midnight
 * using UsageStatsManager.queryEvents, with a short in-memory TTL cache to keep
 * AccessibilityService event handling lightweight and battery-friendly.
 */
object GatekeeperUsageStats {
  private val cacheLock = Any()
  private var cachedAtMs: Long = 0L
  private var cachedDayKey: Int = -1
  private var cachedMinutes: Map<String, Int> = emptyMap()

  fun hasUsageAccess(context: Context): Boolean {
    return try {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      } else {
        @Suppress("DEPRECATION")
        appOps.checkOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      }
      mode == AppOpsManager.MODE_ALLOWED
    } catch (_: Throwable) {
      false
    }
  }

  fun getTodayUsageMinutesForPackage(
    context: Context,
    packageName: String,
    nowMs: Long,
    cacheTtlMs: Long = GatekeeperStore.DEFAULT_USAGE_CACHE_TTL_MS
  ): Int {
    if (!hasUsageAccess(context)) return 0
    val map = getAllTodayUsageMinutes(context, nowMs, cacheTtlMs)
    return map[packageName.lowercase()] ?: 0
  }

  fun getTodayUsageMinutesMap(
    context: Context,
    packageNames: List<String>,
    nowMs: Long,
    cacheTtlMs: Long = GatekeeperStore.DEFAULT_USAGE_CACHE_TTL_MS
  ): Map<String, Int> {
    if (!hasUsageAccess(context)) return emptyMap()
    val all = getAllTodayUsageMinutes(context, nowMs, cacheTtlMs)
    val result = mutableMapOf<String, Int>()
    for (pkg in packageNames) {
      result[pkg] = all[pkg.lowercase()] ?: 0
    }
    return result
  }

  private fun getAllTodayUsageMinutes(
    context: Context,
    nowMs: Long,
    cacheTtlMs: Long
  ): Map<String, Int> {
    val cal = Calendar.getInstance().apply { timeInMillis = nowMs }
    val dayKey = cal.get(Calendar.YEAR) * 1000 + cal.get(Calendar.DAY_OF_YEAR)

    synchronized(cacheLock) {
      if (dayKey == cachedDayKey && (nowMs - cachedAtMs) in 0 until cacheTtlMs) {
        return cachedMinutes
      }
    }

    val computed = queryUsageEventsMinutesSinceMidnight(context, nowMs)
    synchronized(cacheLock) {
      cachedDayKey = dayKey
      cachedAtMs = nowMs
      cachedMinutes = computed
    }
    return computed
  }

  private fun queryUsageEventsMinutesSinceMidnight(context: Context, nowMs: Long): Map<String, Int> {
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
      ?: return emptyMap()
    val cal = Calendar.getInstance().apply {
      timeInMillis = nowMs
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val startOfDayMs = cal.timeInMillis

    val totalsMs = mutableMapOf<String, Long>()
    val activeStartByPkg = mutableMapOf<String, Long>()

    try {
      val events = usm.queryEvents(startOfDayMs, nowMs) ?: return emptyMap()
      val event = UsageEvents.Event()
      while (events.hasNextEvent()) {
        events.getNextEvent(event)
        val pkg = event.packageName?.lowercase() ?: continue
        val eventTime = event.timeStamp
        if (eventTime < startOfDayMs || eventTime > nowMs) continue

        val type = event.eventType
        val isResume = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          type == UsageEvents.Event.ACTIVITY_RESUMED
        } else {
          @Suppress("DEPRECATION")
          type == UsageEvents.Event.MOVE_TO_FOREGROUND
        }
        val isPause = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          type == UsageEvents.Event.ACTIVITY_PAUSED || type == UsageEvents.Event.ACTIVITY_STOPPED
        } else {
          @Suppress("DEPRECATION")
          type == UsageEvents.Event.MOVE_TO_BACKGROUND
        }

        if (isResume) {
          if (!activeStartByPkg.containsKey(pkg)) {
            activeStartByPkg[pkg] = eventTime
          }
        } else if (isPause) {
          val started = activeStartByPkg.remove(pkg)
          if (started != null && eventTime > started) {
            totalsMs[pkg] = (totalsMs[pkg] ?: 0L) + (eventTime - started)
          }
        }
      }
      // Credit ongoing foreground sessions up to nowMs.
      for ((pkg, started) in activeStartByPkg) {
        if (nowMs > started) {
          totalsMs[pkg] = (totalsMs[pkg] ?: 0L) + (nowMs - started)
        }
      }
    } catch (_: Throwable) {
      return emptyMap()
    }

    val minutes = mutableMapOf<String, Int>()
    for ((pkg, ms) in totalsMs) {
      val mins = (ms / 60_000L).toInt()
      if (mins > 0) {
        minutes[pkg] = mins
      }
    }
    return minutes
  }
}
