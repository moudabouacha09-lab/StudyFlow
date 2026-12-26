package space.manus.study.gatekeeper

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CountDownTimer
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Full-screen native Lock Activity styled in THE SYSTEM void/abyss/cyan/crimson palette.
 * Renders immediately with zero JS boot latency — works even when Hermes/JS is killed.
 */
class GatekeeperLockActivity : Activity() {
  companion object {
    const val EXTRA_PACKAGE_NAME = "packageName"
    const val EXTRA_APP_LABEL = "appLabel"
    const val EXTRA_REASON = "reason"
    const val EXTRA_USAGE_MINUTES = "usageMinutes"
    const val EXTRA_LIMIT_MINUTES = "limitMinutes"

    @Volatile
    var isActivityVisible: Boolean = false
  }

  private val voidColor = Color.parseColor("#03060E")
  private val abyssColor = Color.parseColor("#070E1F")
  private val cyanColor = Color.parseColor("#00E5FF")
  private val crimsonColor = Color.parseColor("#FF2A55")
  private val goldColor = Color.parseColor("#F5B731")
  private val text1Color = Color.parseColor("#F0F6FF")
  private val text2Color = Color.parseColor("#94A8C8")

  private var targetPackage = ""
  private var targetLabel = ""
  private var blockReason = "blocklist_limit"
  private var usageMinutes = 0
  private var limitMinutes = 0

  private var overrideTimer: CountDownTimer? = null
  private var overrideSecondsRemaining = 60
  private var overrideReady = false
  private var overrideContainer: LinearLayout? = null
  private var overrideCountdownText: TextView? = null
  private var overridePhraseInput: EditText? = null
  private var overrideConfirmButton: Button? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    GatekeeperOverlayController.dismiss(this)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
    }
    readExtras(intent)
    renderUi()
  }

  override fun onNewIntent(intent: Intent?) {
    super.onNewIntent(intent)
    GatekeeperOverlayController.dismiss(this)
    if (intent != null) {
      setIntent(intent)
      cancelOverrideTimer()
      readExtras(intent)
      renderUi()
    }
  }

  override fun onResume() {
    super.onResume()
    isActivityVisible = true
    GatekeeperOverlayController.dismiss(this)
  }

  override fun onPause() {
    isActivityVisible = false
    super.onPause()
    // Pause/reset countdown if user leaves screen so 60s friction cannot be cheated in background.
    cancelOverrideTimer()
  }

  override fun onDestroy() {
    cancelOverrideTimer()
    super.onDestroy()
  }

  @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
  override fun onBackPressed() {
    goHome()
  }

  private fun readExtras(intent: Intent?) {
    targetPackage = intent?.getStringExtra(EXTRA_PACKAGE_NAME)?.trim().orEmpty()
    targetLabel = intent?.getStringExtra(EXTRA_APP_LABEL)?.trim().orEmpty()
      .ifEmpty { targetPackage.ifEmpty { "Blocked App" } }
    blockReason = intent?.getStringExtra(EXTRA_REASON)?.trim().orEmpty()
      .ifEmpty { "blocklist_limit" }
    usageMinutes = intent?.getIntExtra(EXTRA_USAGE_MINUTES, 0) ?: 0
    limitMinutes = intent?.getIntExtra(EXTRA_LIMIT_MINUTES, 0) ?: 0
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics
    ).toInt()

  private fun reasonLabel(reason: String): String = when (reason) {
    "manual_lock" -> "MANUAL LOCK (NEZU)"
    "allowlist_blocked" -> "ALLOWLIST ACTIVE"
    "blocklist_gate" -> "GATE FOCUS LOCK"
    "blocklist_always" -> "BLOCKED APP"
    "blocklist_limit" -> "DAILY LIMIT REACHED"
    else -> "HOLD ENFORCED"
  }

  private fun renderUi() {
    val policy = GatekeeperStore.getPolicy(this)
    overrideSecondsRemaining = (policy.emergencyWaitMs / 1000L).toInt().coerceAtLeast(10)
    overrideReady = false

    val scroll = ScrollView(this).apply {
      setBackgroundColor(voidColor)
      isFillViewport = true
    }

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(dp(20), dp(40), dp(20), dp(32))
    }

    // Outer SYSTEM window card
    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(20), dp(24), dp(20), dp(24))
      background = GradientDrawable().apply {
        setColor(abyssColor)
        setStroke(dp(2), crimsonColor)
        cornerRadius = dp(6).toFloat()
      }
    }

    card.addView(TextView(this).apply {
      text = "[ THE SYSTEM // GATEKEEPER ]"
      setTextColor(cyanColor)
      textSize = 12f
      typeface = Typeface.MONOSPACE
      gravity = Gravity.CENTER
    })

    // Reason chip
    val badge = TextView(this).apply {
      text = reasonLabel(blockReason)
      setTextColor(crimsonColor)
      textSize = 12f
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      setPadding(dp(12), dp(6), dp(12), dp(6))
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#24FF2A55"))
        setStroke(dp(1), crimsonColor)
        cornerRadius = dp(4).toFloat()
      }
    }
    card.addView(badge, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.WRAP_CONTENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply {
      gravity = Gravity.CENTER_HORIZONTAL
      topMargin = dp(12)
      bottomMargin = dp(16)
    })

    card.addView(TextView(this).apply {
      text = targetLabel
      setTextColor(text1Color)
      textSize = 26f
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
    })

    card.addView(TextView(this).apply {
      text = targetPackage
      setTextColor(text2Color)
      textSize = 12f
      typeface = Typeface.MONOSPACE
      gravity = Gravity.CENTER
      setPadding(0, dp(4), 0, dp(20))
    })

    // Telemetry strip (Usage / Limit / Streak / XP at stake)
    val metricsBox = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(14), dp(14), dp(14), dp(14))
      background = GradientDrawable().apply {
        setColor(voidColor)
        setStroke(dp(1), Color.parseColor("#3300E5FF"))
        cornerRadius = dp(4).toFloat()
      }
    }

    metricsBox.addView(buildMetricRow("TIME USED TODAY", "${usageMinutes} min", text1Color))
    metricsBox.addView(buildMetricRow(
      "DAILY LIMIT",
      if (limitMinutes > 0) "${limitMinutes} min" else if (blockReason == "allowlist_blocked") "Allowlist Only" else "0 min (Locked)",
      crimsonColor
    ))
    metricsBox.addView(buildMetricRow("STREAK AT STAKE", "${policy.streak} day(s)", cyanColor))
    metricsBox.addView(buildMetricRow("XP AT STAKE", "${policy.xpAtStake} XP", goldColor))
    if (policy.activeQuestLabel.isNotBlank()) {
      metricsBox.addView(buildMetricRow("ACTIVE QUEST", policy.activeQuestLabel, cyanColor))
    }

    card.addView(metricsBox, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply {
      bottomMargin = dp(20)
    })

    // Primary button: HOLD — back to quest
    card.addView(Button(this).apply {
      text = "HOLD — BACK TO QUEST"
      setTextColor(voidColor)
      textSize = 14f
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      isAllCaps = false
      background = GradientDrawable().apply {
        setColor(cyanColor)
        cornerRadius = dp(4).toFloat()
      }
      setOnClickListener {
        GatekeeperStore.enqueueEvent(
          this@GatekeeperLockActivity,
          "hold",
          targetPackage,
          System.currentTimeMillis()
        )
        openMainApp()
      }
    }, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      dp(50)
    ).apply {
      bottomMargin = dp(10)
    })

    // Secondary button: Request PASS (Architect negotiation)
    card.addView(Button(this).apply {
      text = "REQUEST PASS (ARCHITECT)"
      setTextColor(text1Color)
      textSize = 14f
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      isAllCaps = false
      background = GradientDrawable().apply {
        setColor(voidColor)
        setStroke(dp(1), crimsonColor)
        cornerRadius = dp(4).toFloat()
      }
      setOnClickListener {
        openArchitectNegotiation(policy.appScheme)
      }
    }, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      dp(50)
    ).apply {
      bottomMargin = dp(12)
    })

    // Go Home subtle action
    card.addView(TextView(this).apply {
      text = "Go to Home Screen"
      setTextColor(text2Color)
      textSize = 13f
      gravity = Gravity.CENTER
      setPadding(dp(8), dp(10), dp(8), dp(10))
      setOnClickListener {
        GatekeeperStore.enqueueEvent(
          this@GatekeeperLockActivity,
          "hold",
          targetPackage,
          System.currentTimeMillis()
        )
        goHome()
      }
    })

    root.addView(card)

    // Deliberate 60s emergency override (collapsed by default)
    val overrideToggle = TextView(this).apply {
      text = "Emergency Override (60s friction)"
      setTextColor(text2Color)
      textSize = 12f
      gravity = Gravity.CENTER
      setPadding(dp(12), dp(18), dp(12), dp(8))
      setOnClickListener {
        val box = overrideContainer ?: return@setOnClickListener
        if (box.visibility == View.VISIBLE) {
          box.visibility = View.GONE
          cancelOverrideTimer()
        } else {
          box.visibility = View.VISIBLE
          startOverrideTimer(policy.emergencyWaitMs, policy.emergencyPhrase)
        }
      }
    }
    root.addView(overrideToggle)

    val ovBox = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      visibility = View.GONE
      setPadding(dp(16), dp(16), dp(16), dp(16))
      background = GradientDrawable().apply {
        setColor(abyssColor)
        setStroke(dp(1), Color.parseColor("#55FF2A55"))
        cornerRadius = dp(4).toFloat()
      }
    }

    val countdown = TextView(this).apply {
      text = "Wait ${overrideSecondsRemaining}s before emergency unlock is armed."
      setTextColor(crimsonColor)
      textSize = 13f
      gravity = Gravity.CENTER
    }
    ovBox.addView(countdown)

    ovBox.addView(TextView(this).apply {
      text = "Type exactly:\n${policy.emergencyPhrase}\n\nGrants ${policy.emergencyUnlockMinutes} min and resets Gatekeeper streak."
      setTextColor(text2Color)
      textSize = 12f
      gravity = Gravity.CENTER
      setPadding(0, dp(10), 0, dp(10))
    })

    val phraseEdit = EditText(this).apply {
      hint = "Type override phrase"
      setHintTextColor(text2Color)
      setTextColor(text1Color)
      textSize = 14f
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      setPadding(dp(12), dp(10), dp(12), dp(10))
      background = GradientDrawable().apply {
        setColor(voidColor)
        setStroke(dp(1), Color.parseColor("#4494A8C8"))
        cornerRadius = dp(4).toFloat()
      }
    }
    phraseEdit.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
      override fun afterTextChanged(s: Editable?) {
        refreshOverrideButtonState(policy.emergencyPhrase)
      }
    })
    ovBox.addView(phraseEdit, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply {
      bottomMargin = dp(10)
    })

    val confirmBtn = Button(this).apply {
      text = "CONFIRM EMERGENCY UNLOCK (${policy.emergencyUnlockMinutes}m)"
      isEnabled = false
      alpha = 0.45f
      setTextColor(text1Color)
      textSize = 12f
      isAllCaps = false
      background = GradientDrawable().apply {
        setColor(crimsonColor)
        cornerRadius = dp(4).toFloat()
      }
      setOnClickListener {
        val now = System.currentTimeMillis()
        GatekeeperStore.grantEmergencyPass(
          this@GatekeeperLockActivity,
          targetPackage,
          policy.emergencyUnlockMinutes,
          now
        )
        GatekeeperStore.enqueueEvent(
          this@GatekeeperLockActivity,
          "emergency_override",
          targetPackage,
          now,
          policy.emergencyUnlockMinutes
        )
        finish()
      }
    }
    ovBox.addView(confirmBtn, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      dp(46)
    ))

    overrideContainer = ovBox
    overrideCountdownText = countdown
    overridePhraseInput = phraseEdit
    overrideConfirmButton = confirmBtn
    root.addView(ovBox)

    scroll.addView(root)
    setContentView(scroll)
  }

  private fun buildMetricRow(label: String, value: String, valueColor: Int): View {
    return LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(0, dp(5), 0, dp(5))
      addView(TextView(this@GatekeeperLockActivity).apply {
        text = label
        setTextColor(text2Color)
        textSize = 12f
        typeface = Typeface.MONOSPACE
      }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
      addView(TextView(this@GatekeeperLockActivity).apply {
        text = value
        setTextColor(valueColor)
        textSize = 13f
        setTypeface(Typeface.DEFAULT, Typeface.BOLD)
        gravity = Gravity.END
      })
    }
  }

  private fun startOverrideTimer(waitMs: Long, requiredPhrase: String) {
    cancelOverrideTimer()
    overrideReady = false
    refreshOverrideButtonState(requiredPhrase)
    overrideTimer = object : CountDownTimer(waitMs, 1_000L) {
      override fun onTick(millisUntilFinished: Long) {
        val sec = ((millisUntilFinished + 999L) / 1000L).toInt()
        overrideCountdownText?.text = "Wait ${sec}s before emergency unlock is armed."
      }

      override fun onFinish() {
        overrideReady = true
        overrideCountdownText?.text = "Timer complete. Enter the exact phrase to unlock."
        refreshOverrideButtonState(requiredPhrase)
      }
    }.start()
  }

  private fun cancelOverrideTimer() {
    overrideTimer?.cancel()
    overrideTimer = null
    overrideReady = false
  }

  private fun refreshOverrideButtonState(requiredPhrase: String) {
    val entered = overridePhraseInput?.text?.toString().orEmpty()
      .trim().replace(Regex("\\s+"), " ").uppercase()
    val expected = requiredPhrase.trim().replace(Regex("\\s+"), " ").uppercase()
    val enabled = overrideReady && entered == expected
    overrideConfirmButton?.isEnabled = enabled
    overrideConfirmButton?.alpha = if (enabled) 1.0f else 0.45f
  }

  private fun openMainApp() {
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    if (launch != null) {
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      startActivity(launch)
    } else {
      goHome()
    }
    finish()
  }

  private fun openArchitectNegotiation(scheme: String) {
    GatekeeperStore.setPendingPassRequest(
      this,
      targetPackage,
      targetLabel,
      System.currentTimeMillis()
    )
    try {
      val uri = Uri.parse(
        "$scheme://architect?section=chat&passRequest=" +
          Uri.encode(targetPackage) + "&appLabel=" + Uri.encode(targetLabel)
      )
      val intent = Intent(Intent.ACTION_VIEW, uri).apply {
        setPackage(packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
      startActivity(intent)
    } catch (_: Throwable) {
      openMainApp()
      return
    }
    finish()
  }

  private fun goHome() {
    val home = Intent(Intent.ACTION_MAIN).apply {
      addCategory(Intent.CATEGORY_HOME)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }
    startActivity(home)
    finish()
  }
}
