package space.manus.study.gatekeeper

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Lightweight SYSTEM-styled overlay shield shown as a fallback when
 * SYSTEM_ALERT_WINDOW is granted and an OEM ROM delays background activity launch.
 */
object GatekeeperOverlayController {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var overlayView: View? = null
  private var pendingShowRunnable: Runnable? = null

  private val VOID = Color.parseColor("#03060E")
  private val ABYSS = Color.parseColor("#070E1F")
  private val CYAN = Color.parseColor("#00E5FF")
  private val CRIMSON = Color.parseColor("#FF2A55")
  private val TEXT1 = Color.parseColor("#F0F6FF")
  private val TEXT2 = Color.parseColor("#94A8C8")

  fun canDrawOverlay(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)

  fun showFallbackIfNotVisible(
    context: Context,
    packageName: String,
    evaluation: GatekeeperEvaluation,
    delayMs: Long = 350L
  ) {
    if (!canDrawOverlay(context)) return
    val appCtx = context.applicationContext
    mainHandler.post {
      pendingShowRunnable?.let { mainHandler.removeCallbacks(it) }
      val runnable = Runnable {
        pendingShowRunnable = null
        if (!GatekeeperLockActivity.isActivityVisible) {
          show(appCtx, packageName, evaluation)
        }
      }
      pendingShowRunnable = runnable
      mainHandler.postDelayed(runnable, delayMs)
    }
  }

  fun show(context: Context, packageName: String, evaluation: GatekeeperEvaluation) {
    if (!canDrawOverlay(context)) return
    mainHandler.post {
      try {
        dismissInternal(context)
        val appCtx = context.applicationContext
        val wm = appCtx.getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return@post
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
          @Suppress("DEPRECATION")
          WindowManager.LayoutParams.TYPE_PHONE
        }
        val params = WindowManager.LayoutParams(
          WindowManager.LayoutParams.MATCH_PARENT,
          WindowManager.LayoutParams.MATCH_PARENT,
          type,
          WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
          PixelFormat.TRANSLUCENT
        ).apply {
          gravity = Gravity.CENTER
        }

        val view = buildView(appCtx, packageName, evaluation)
        wm.addView(view, params)
        overlayView = view
      } catch (_: Throwable) {
        overlayView = null
      }
    }
  }

  fun dismiss(context: Context) {
    mainHandler.post {
      pendingShowRunnable?.let { mainHandler.removeCallbacks(it) }
      pendingShowRunnable = null
      dismissInternal(context)
    }
  }

  private fun dismissInternal(context: Context) {
    pendingShowRunnable?.let { mainHandler.removeCallbacks(it) }
    pendingShowRunnable = null
    val view = overlayView ?: return
    overlayView = null
    try {
      val wm = context.applicationContext.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
      wm?.removeView(view)
    } catch (_: Throwable) {}
  }

  private fun dp(context: Context, value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      context.resources.displayMetrics
    ).toInt()

  private fun buildView(
    context: Context,
    packageName: String,
    evaluation: GatekeeperEvaluation
  ): View {
    val root = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(VOID)
      setPadding(dp(context, 24), dp(context, 24), dp(context, 24), dp(context, 24))
    }

    val card = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(context, 20), dp(context, 24), dp(context, 20), dp(context, 24))
      background = GradientDrawable().apply {
        setColor(ABYSS)
        setStroke(dp(context, 2), CRIMSON)
        cornerRadius = dp(context, 8).toFloat()
      }
    }

    card.addView(TextView(context).apply {
      text = "[ THE SYSTEM // GATEKEEPER ]"
      setTextColor(CYAN)
      textSize = 12f
      typeface = Typeface.MONOSPACE
      gravity = Gravity.CENTER
    })

    card.addView(TextView(context).apply {
      text = "${evaluation.appLabel} LOCKED"
      setTextColor(TEXT1)
      textSize = 22f
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      setPadding(0, dp(context, 12), 0, dp(context, 8))
    })

    card.addView(TextView(context).apply {
      text = "Used today: ${evaluation.usageTodayMinutes}m" +
        if (evaluation.limitMinutes > 0) " / ${evaluation.limitMinutes}m limit" else ""
      setTextColor(TEXT2)
      textSize = 14f
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(context, 20))
    })

    card.addView(Button(context).apply {
      text = "HOLD — BACK TO QUEST"
      setTextColor(VOID)
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      background = GradientDrawable().apply {
        setColor(CYAN)
        cornerRadius = dp(context, 4).toFloat()
      }
      setOnClickListener {
        GatekeeperStore.enqueueEvent(context, "hold", packageName, System.currentTimeMillis())
        dismiss(context)
        context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
          it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
          context.startActivity(it)
        }
      }
    }, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      dp(context, 48)
    ).apply {
      bottomMargin = dp(context, 10)
    })

    card.addView(Button(context).apply {
      text = "REQUEST PASS"
      setTextColor(CYAN)
      setTypeface(Typeface.DEFAULT, Typeface.BOLD)
      background = GradientDrawable().apply {
        setColor(VOID)
        setStroke(dp(context, 1), CRIMSON)
        cornerRadius = dp(context, 4).toFloat()
      }
      setOnClickListener {
        val policy = GatekeeperStore.getPolicy(context)
        GatekeeperStore.setPendingPassRequest(
          context,
          packageName,
          evaluation.appLabel,
          System.currentTimeMillis()
        )
        dismiss(context)
        try {
          val uri = Uri.parse(
            "${policy.appScheme}://architect?section=chat&passRequest=" +
              Uri.encode(packageName) + "&appLabel=" + Uri.encode(evaluation.appLabel)
          )
          context.startActivity(
            Intent(Intent.ACTION_VIEW, uri).apply {
              setPackage(context.packageName)
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
          )
        } catch (_: Throwable) {
          context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
            it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            context.startActivity(it)
          }
        }
      }
    }, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      dp(context, 48)
    ))

    root.addView(card, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.MATCH_PARENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ))
    return root
  }
}
