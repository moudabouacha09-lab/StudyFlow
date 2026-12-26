# THE SYSTEM — by the Architect (StudyFlow v2)

Personal offline-first study RPG built with Expo / React Native (SDK 54, RN 0.81, New Architecture) for Android.

## Features
- **Offline Study RPG**: Gates, Red Gates, Boss Raids, Daily/Weekly Quests, Habits, Shadow Army, Armory, Shop, append-only XP/Gold ledger, and S1 Curriculum GPA simulator.
- **Architect AI**: Gemini chat with confirm-first audited mutations + local offline commands.
- **Supabase Sync & Nezu Remote Control**: Optional auto-push/pull of `SystemSaveV2` + `system_commands` polling.
- **Gatekeeper (Real Android App-Lock)**: Native Kotlin Expo module (`modules/system-gatekeeper`) + config plugin (`plugins/withSystemGatekeeper.js`) supporting Blocklist & Allowlist modes, instant foreground blocking, diminishing PASS grants, escalating cooldowns, hard daily ceilings, Nezu remote commands, and Architect PASS/HOLD negotiation.

---

## Gatekeeper App-Lock Setup (Android & realme UI / ColorOS)

Personal sideloaded APK only. After installing the APK:

1. **Allow Restricted Settings (Android 13–15 sideloaded APKs)**
   - Open **Settings → Apps → App Management → THE SYSTEM**.
   - Tap **⋮ (top-right)** → **Allow restricted settings** (confirm PIN/biometric).
   - If you skip this, Accessibility Service will appear greyed out.
2. **Open THE SYSTEM → ARSENAL → SETTINGS → Gatekeeper App-Lock**
   - Follow the **Fix Next** onboarding button to grant all 5 permissions:
     1. **Accessibility Service** — turn on **THE SYSTEM Gatekeeper**. Reads foreground package names only (`canRetrieveWindowContent="false"`).
     2. **Usage Access** — enable for THE SYSTEM so per-app daily minutes are measured accurately.
     3. **Display Over Other Apps** — optional-but-recommended fallback overlay if realme UI delays Lock Activity launch.
     4. **Battery Optimization Exempt** — set Battery usage to **Allow background activity / Unrestricted**.
     5. **Notifications** — allow notifications for Gate & Gatekeeper reminders.
3. **Extra realme UI / ColorOS Background Stability**
   - **Settings → Battery → More settings → App battery management → THE SYSTEM** → enable **Allow foreground activity**, **Allow background activity**, and **Allow auto launch**.
   - Open Recents, tap **⋮** on THE SYSTEM card → **Lock** so "Close all" doesn't kill the process.
4. **Pick Your Apps & Mode**
   - **BLOCKLIST**: pick distracting apps (Instagram, TikTok, etc.), set daily limit (`Always / 5m / 10m / 15m / 30m / 60m`), and toggle **Always lock during active Gate**.
   - **ALLOWLIST**: keeps THE SYSTEM, emergency/phone, SMS, clock, maps, camera, settings, keyboard, launcher, and common authenticators open; locks everything else (always, or only during active Gate sessions).
5. **Optional Uninstall Guard (Device Admin)**
   - Off by default. If you explicitly opt in from ARSENAL → SETTINGS, Android adds extra friction before uninstalling THE SYSTEM. Declares zero wipe/password/lock policies.

---

## Deterministic PASS / HOLD Rules

Stored in `lib/balance.ts` (`GATEKEEPER_BALANCE`) and enforced in pure TypeScript (`lib/gatekeeper-rules.ts`) and Kotlin (`GatekeeperPolicy.kt`). **The Architect / Gemini cannot waive ceilings, cooldowns, or costs.**

- **Diminishing PASS durations**: `10 → 5 → 3` minutes per app per day.
- **Escalating cooldowns**: `15 → 30 → 60` minutes after a PASS expires.
- **Hard daily ceilings**: max `3` passes (`18 min`) per app per day, `6` passes (`36 min`) globally per day.
- **Configurable cost** (default `gold`):
  - **Gold**: `40 / 80 / 150`
  - **XP**: `60 / 120 / 200`
  - **Micro-quest**: complete a `≥ 15 min` focus session within the last 45 minutes.
- **Safety escapes**:
  - Emergency calls, default dialer/SMS, launcher, keyboard, Settings, and THE SYSTEM itself are **never blocked**.
  - On the lock screen, **Emergency Override** requires waiting **60 seconds** on-screen (timer cancels if backgrounded) and typing `I CHOOSE TO BREAK FOCUS`. It grants a 5-minute bypass and resets your Gatekeeper discipline streak.

---

## Nezu Remote Commands (`public.system_commands`)

In addition to existing commands (`set_model`, `set_setting`, `add_xp`, `add_gold`, `log_session`, `add_habit`, `create_quest`, `message`, `sync_now`, `list_files`, `export_files`), Nezu can insert:

```json
{ "type": "gatekeeper_mode", "mode": "blocklist" }
{ "type": "gatekeeper_mode", "mode": "allowlist", "allowlistOnlyDuringGate": true }
{ "type": "set_blocklist", "packages": ["com.instagram.android", "com.zhiliaoapp.musically"], "limits": { "com.instagram.android": 15, "com.zhiliaoapp.musically": 0 } }
{ "type": "set_allowlist", "packages": ["com.my.bank", "com.google.android.apps.docs"] }
{ "type": "lock_app", "packageName": "com.instagram.android", "minutes": 90, "reason": "Evening study block" }
{ "type": "unlock_app", "packageName": "com.instagram.android", "minutes": 5, "reason": "Check DM" }
{ "type": "gatekeeper_status" }
```

Note: `unlock_app` may waive cost, but **cannot bypass diminishing durations, cooldowns, or daily ceilings**.

---

## Honest Limits & Known Bypasses

- **Android cannot truly prevent force-stop, uninstall, disabling Accessibility in Settings, or Safe Mode bypass without Device Owner (MDM) provisioning.** Gatekeeper is **strong friction**, not a prison.
- **Battery & Privacy**: `GatekeeperAccessibilityService` is strictly event-driven (`TYPE_WINDOW_STATE_CHANGED`, zero polling loops, `canRetrieveWindowContent="false"`). Usage stats are cached in memory for 30s.
- **Personal APK only**: Accessibility + `SYSTEM_ALERT_WINDOW` + `QUERY_ALL_PACKAGES` are sensitive permissions; this build is for personal sideloading only and is **not Google Play Store policy compliant as-is**.
- **iOS out of scope**: Equivalent blocking on iOS requires Apple's Family Controls entitlement.
