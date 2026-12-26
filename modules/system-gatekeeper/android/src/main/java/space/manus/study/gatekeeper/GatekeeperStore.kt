package space.manus.study.gatekeeper

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

data class GatekeeperBlockedAppNative(
  val packageName: String,
  val label: String,
  val dailyLimitMinutes: Int,
  val lockDuringGate: Boolean
)

data class GatekeeperActivePassNative(
  val packageName: String,
  val expiresAt: Long,
  val durationMinutes: Int,
  val grantedBy: String
)

data class GatekeeperManualLockNative(
  val packageName: String,
  val lockedUntil: Long,
  val reason: String
)

data class GatekeeperPolicySnapshot(
  val mode: String,
  val allowlistOnlyDuringGate: Boolean,
  val isGateActive: Boolean,
  val blocklist: List<GatekeeperBlockedAppNative>,
  val allowlist: Set<String>,
  val activePasses: Map<String, GatekeeperActivePassNative>,
  val manualLocks: Map<String, GatekeeperManualLockNative>,
  val streak: Int,
  val xpAtStake: Int,
  val gold: Int,
  val activeQuestLabel: String,
  val appScheme: String,
  val emergencyPhrase: String,
  val emergencyWaitMs: Long,
  val emergencyUnlockMinutes: Int,
  val enforcementDebounceMs: Long,
  val usageCacheTtlMs: Long
)

data class GatekeeperPendingPassRequest(
  val packageName: String,
  val appLabel: String,
  val timestampMs: Long
)

/**
 * SharedPreferences-backed native store so Gatekeeper policy, passes, locks, HUD
 * context, and queued telemetry events persist even when JS / Hermes is killed.
 */
object GatekeeperStore {
  private const val PREFS_NAME = "system_gatekeeper_prefs"
  private const val KEY_POLICY_JSON = "policy_json"
  private const val KEY_EMERGENCY_PASSES_JSON = "emergency_passes_json"
  private const val KEY_EVENTS_JSON = "events_json"
  private const val KEY_PENDING_PASS_JSON = "pending_pass_json"
  private const val KEY_SERVICE_CONNECTED = "service_connected"
  private const val KEY_LAST_ENFORCED_PKG = "last_enforced_pkg"
  private const val KEY_LAST_ENFORCED_AT = "last_enforced_at"
  private const val KEY_LAST_CHECKIN_AT_MAP = "last_checkin_at_map"
  private const val MAX_QUEUED_EVENTS = 250
  private const val CHECKIN_DEDUPE_MS = 60_000L

  const val DEFAULT_EMERGENCY_PHRASE = "I CHOOSE TO BREAK FOCUS"
  const val DEFAULT_EMERGENCY_WAIT_MS = 60_000L
  const val DEFAULT_EMERGENCY_UNLOCK_MINUTES = 5
  const val DEFAULT_DEBOUNCE_MS = 1_500L
  const val DEFAULT_USAGE_CACHE_TTL_MS = 30_000L
  const val DEFAULT_SCHEME = "manus20260330083521"

  private val lock = Any()

  @Volatile
  private var cachedPolicyRaw: String? = null

  @Volatile
  private var cachedPolicy: GatekeeperPolicySnapshot? = null

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun savePolicyJson(context: Context, json: String): Boolean {
    return try {
      val parsed = parsePolicyJson(json)
      synchronized(lock) {
        prefs(context).edit().putString(KEY_POLICY_JSON, json).apply()
        cachedPolicyRaw = json
        cachedPolicy = parsed
      }
      true
    } catch (_: Throwable) {
      false
    }
  }

  fun getPolicy(context: Context): GatekeeperPolicySnapshot {
    val raw = prefs(context).getString(KEY_POLICY_JSON, null) ?: return defaultPolicy()
    synchronized(lock) {
      if (raw == cachedPolicyRaw && cachedPolicy != null) {
        return cachedPolicy!!
      }
      val parsed = try {
        parsePolicyJson(raw)
      } catch (_: Throwable) {
        defaultPolicy()
      }
      cachedPolicyRaw = raw
      cachedPolicy = parsed
      return parsed
    }
  }

  private fun defaultPolicy(): GatekeeperPolicySnapshot = GatekeeperPolicySnapshot(
    mode = "off",
    allowlistOnlyDuringGate = false,
    isGateActive = false,
    blocklist = emptyList(),
    allowlist = emptySet(),
    activePasses = emptyMap(),
    manualLocks = emptyMap(),
    streak = 0,
    xpAtStake = 0,
    gold = 0,
    activeQuestLabel = "",
    appScheme = DEFAULT_SCHEME,
    emergencyPhrase = DEFAULT_EMERGENCY_PHRASE,
    emergencyWaitMs = DEFAULT_EMERGENCY_WAIT_MS,
    emergencyUnlockMinutes = DEFAULT_EMERGENCY_UNLOCK_MINUTES,
    enforcementDebounceMs = DEFAULT_DEBOUNCE_MS,
    usageCacheTtlMs = DEFAULT_USAGE_CACHE_TTL_MS
  )

  private fun parsePolicyJson(json: String): GatekeeperPolicySnapshot {
    val root = JSONObject(json)
    val mode = root.optString("mode", "off").ifBlank { "off" }
    val allowlistOnlyDuringGate = root.optBoolean("allowlistOnlyDuringGate", false)
    val isGateActive = root.optBoolean("isGateActive", false)

    val blocklist = mutableListOf<GatekeeperBlockedAppNative>()
    val blockArr = root.optJSONArray("blocklist")
    if (blockArr != null) {
      for (i in 0 until blockArr.length()) {
        val obj = blockArr.optJSONObject(i) ?: continue
        val pkg = obj.optString("packageName", "").trim()
        if (pkg.isEmpty()) continue
        blocklist.add(
          GatekeeperBlockedAppNative(
            packageName = pkg,
            label = obj.optString("label", pkg).ifBlank { pkg },
            dailyLimitMinutes = obj.optInt("dailyLimitMinutes", 15).coerceAtLeast(0),
            lockDuringGate = obj.optBoolean("lockDuringGate", true)
          )
        )
      }
    }

    val allowlist = mutableSetOf<String>()
    val allowArr = root.optJSONArray("allowlist")
    if (allowArr != null) {
      for (i in 0 until allowArr.length()) {
        val pkg = allowArr.optString(i, "").trim().lowercase()
        if (pkg.isNotEmpty()) allowlist.add(pkg)
      }
    }

    val activePasses = mutableMapOf<String, GatekeeperActivePassNative>()
    val passesObj = root.optJSONObject("activePasses")
    if (passesObj != null) {
      val keys = passesObj.keys()
      while (keys.hasNext()) {
        val k = keys.next()
        val obj = passesObj.optJSONObject(k) ?: continue
        val pkg = obj.optString("packageName", k).trim()
        val expiresAt = obj.optLong("expiresAt", 0L)
        if (pkg.isNotEmpty() && expiresAt > 0L) {
          activePasses[pkg.lowercase()] = GatekeeperActivePassNative(
            packageName = pkg,
            expiresAt = expiresAt,
            durationMinutes = obj.optInt("durationMinutes", 0).coerceAtLeast(0),
            grantedBy = obj.optString("grantedBy", "self_paid")
          )
        }
      }
    }

    val manualLocks = mutableMapOf<String, GatekeeperManualLockNative>()
    val locksObj = root.optJSONObject("manualLocks")
    if (locksObj != null) {
      val keys = locksObj.keys()
      while (keys.hasNext()) {
        val k = keys.next()
        val obj = locksObj.optJSONObject(k) ?: continue
        val pkg = obj.optString("packageName", k).trim()
        val lockedUntil = obj.optLong("lockedUntil", 0L)
        if (pkg.isNotEmpty() && lockedUntil > 0L) {
          manualLocks[pkg.lowercase()] = GatekeeperManualLockNative(
            packageName = pkg,
            lockedUntil = lockedUntil,
            reason = obj.optString("reason", "")
          )
        }
      }
    }

    return GatekeeperPolicySnapshot(
      mode = mode,
      allowlistOnlyDuringGate = allowlistOnlyDuringGate,
      isGateActive = isGateActive,
      blocklist = blocklist,
      allowlist = allowlist,
      activePasses = activePasses,
      manualLocks = manualLocks,
      streak = root.optInt("streak", 0).coerceAtLeast(0),
      xpAtStake = root.optInt("xpAtStake", 0).coerceAtLeast(0),
      gold = root.optInt("gold", 0).coerceAtLeast(0),
      activeQuestLabel = root.optString("activeQuestLabel", ""),
      appScheme = root.optString("appScheme", DEFAULT_SCHEME).ifBlank { DEFAULT_SCHEME },
      emergencyPhrase = root.optString("emergencyPhrase", DEFAULT_EMERGENCY_PHRASE)
        .ifBlank { DEFAULT_EMERGENCY_PHRASE },
      emergencyWaitMs = root.optLong("emergencyWaitMs", DEFAULT_EMERGENCY_WAIT_MS)
        .coerceAtLeast(10_000L),
      emergencyUnlockMinutes = root.optInt("emergencyUnlockMinutes", DEFAULT_EMERGENCY_UNLOCK_MINUTES)
        .coerceIn(1, 30),
      enforcementDebounceMs = root.optLong("enforcementDebounceMs", DEFAULT_DEBOUNCE_MS)
        .coerceAtLeast(400L),
      usageCacheTtlMs = root.optLong("usageCacheTtlMs", DEFAULT_USAGE_CACHE_TTL_MS)
        .coerceAtLeast(5_000L)
    )
  }

  fun grantEmergencyPass(context: Context, packageName: String, minutes: Int, nowMs: Long): Long {
    val cleanPkg = packageName.trim().lowercase()
    val expiresAt = nowMs + minutes.coerceIn(1, 30) * 60_000L
    synchronized(lock) {
      val sp = prefs(context)
      val raw = sp.getString(KEY_EMERGENCY_PASSES_JSON, "{}") ?: "{}"
      val obj = try {
        JSONObject(raw)
      } catch (_: Throwable) {
        JSONObject()
      }
      // Prune expired
      val toRemove = mutableListOf<String>()
      val iter = obj.keys()
      while (iter.hasNext()) {
        val k = iter.next()
        if (obj.optLong(k, 0L) <= nowMs) {
          toRemove.add(k)
        }
      }
      for (k in toRemove) obj.remove(k)
      obj.put(cleanPkg, expiresAt)
      sp.edit().putString(KEY_EMERGENCY_PASSES_JSON, obj.toString()).apply()
    }
    return expiresAt
  }

  fun getEmergencyPassExpiry(context: Context, packageName: String, nowMs: Long): Long? {
    val cleanPkg = packageName.trim().lowercase()
    val raw = prefs(context).getString(KEY_EMERGENCY_PASSES_JSON, null) ?: return null
    return try {
      val obj = JSONObject(raw)
      val expires = obj.optLong(cleanPkg, 0L)
      if (expires > nowMs) expires else null
    } catch (_: Throwable) {
      null
    }
  }

  fun enqueueEvent(
    context: Context,
    kind: String,
    packageName: String,
    timeMs: Long,
    durationMinutes: Int? = null
  ) {
    synchronized(lock) {
      val sp = prefs(context)
      if (kind == "checkin") {
        val mapRaw = sp.getString(KEY_LAST_CHECKIN_AT_MAP, "{}") ?: "{}"
        val mapObj = try { JSONObject(mapRaw) } catch (_: Throwable) { JSONObject() }
        val last = mapObj.optLong(packageName.lowercase(), 0L)
        if (timeMs - last < CHECKIN_DEDUPE_MS) {
          return
        }
        mapObj.put(packageName.lowercase(), timeMs)
        sp.edit().putString(KEY_LAST_CHECKIN_AT_MAP, mapObj.toString()).apply()
      }

      val raw = sp.getString(KEY_EVENTS_JSON, "[]") ?: "[]"
      val arr = try { JSONArray(raw) } catch (_: Throwable) { JSONArray() }
      val ev = JSONObject().apply {
        put("id", "nat_${kind}_${timeMs}_${arr.length()}")
        put("kind", kind)
        put("packageName", packageName)
        put("time", timeMs)
        if (durationMinutes != null) {
          put("durationMinutes", durationMinutes)
        }
      }
      arr.put(ev)
      val trimmed = if (arr.length() > MAX_QUEUED_EVENTS) {
        val copy = JSONArray()
        for (i in (arr.length() - MAX_QUEUED_EVENTS) until arr.length()) {
          copy.put(arr.get(i))
        }
        copy
      } else {
        arr
      }
      sp.edit().putString(KEY_EVENTS_JSON, trimmed.toString()).apply()
    }
  }

  fun consumeEvents(context: Context): List<Map<String, Any>> {
    synchronized(lock) {
      val sp = prefs(context)
      val raw = sp.getString(KEY_EVENTS_JSON, "[]") ?: "[]"
      sp.edit().putString(KEY_EVENTS_JSON, "[]").apply()
      val arr = try { JSONArray(raw) } catch (_: Throwable) { return emptyList() }
      val out = mutableListOf<Map<String, Any>>()
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val item = mutableMapOf<String, Any>(
          "id" to obj.optString("id", "nat_$i"),
          "kind" to obj.optString("kind", "checkin"),
          "packageName" to obj.optString("packageName", ""),
          "time" to obj.optLong("time", 0L).toDouble()
        )
        if (obj.has("durationMinutes")) {
          item["durationMinutes"] = obj.optInt("durationMinutes", 0)
        }
        out.add(item)
      }
      return out
    }
  }

  fun getPendingEventsCount(context: Context): Int {
    val raw = prefs(context).getString(KEY_EVENTS_JSON, "[]") ?: "[]"
    return try { JSONArray(raw).length() } catch (_: Throwable) { 0 }
  }

  fun setPendingPassRequest(context: Context, packageName: String, appLabel: String, nowMs: Long) {
    val obj = JSONObject().apply {
      put("packageName", packageName)
      put("appLabel", appLabel)
      put("timestampMs", nowMs)
    }
    prefs(context).edit().putString(KEY_PENDING_PASS_JSON, obj.toString()).apply()
  }

  fun consumePendingPassRequest(context: Context): GatekeeperPendingPassRequest? {
    synchronized(lock) {
      val sp = prefs(context)
      val raw = sp.getString(KEY_PENDING_PASS_JSON, null) ?: return null
      sp.edit().remove(KEY_PENDING_PASS_JSON).apply()
      return try {
        val obj = JSONObject(raw)
        val pkg = obj.optString("packageName", "").trim()
        if (pkg.isEmpty()) return null
        GatekeeperPendingPassRequest(
          packageName = pkg,
          appLabel = obj.optString("appLabel", pkg).ifBlank { pkg },
          timestampMs = obj.optLong("timestampMs", 0L)
        )
      } catch (_: Throwable) {
        null
      }
    }
  }

  fun setServiceConnected(context: Context, connected: Boolean) {
    prefs(context).edit().putBoolean(KEY_SERVICE_CONNECTED, connected).apply()
  }

  fun isServiceConnected(context: Context): Boolean =
    prefs(context).getBoolean(KEY_SERVICE_CONNECTED, false)

  fun recordEnforced(context: Context, packageName: String, nowMs: Long) {
    prefs(context).edit()
      .putString(KEY_LAST_ENFORCED_PKG, packageName)
      .putLong(KEY_LAST_ENFORCED_AT, nowMs)
      .apply()
  }

  fun getLastEnforcedPackage(context: Context): String =
    prefs(context).getString(KEY_LAST_ENFORCED_PKG, "") ?: ""

  fun getLastEnforcedAt(context: Context): Long =
    prefs(context).getLong(KEY_LAST_ENFORCED_AT, 0L)
}
