# THE SYSTEM (StudyFlow v2) — Release Checklist (§9.2)

Status as of Prompt 7 completion (no GitHub push and no APK build executed — waiting for Mouda's explicit go-ahead).

## 1. Automated / Code-Verified Checks (Completed)

| SPEC-v2 §9.2 Item | Automated Coverage | Status |
|---|---|---|
| Tests pass & v1 migration repeatable | `npm test` (Prompts 1–7 suites + repeated fresh-install migration & zero-drift ledger audit) | Verified in repo |
| No key in repo, bundle, logs, or backups | Secret regex scan (`AIza...`, `sk-...`), `stripSensitiveFieldsFromSettings` allowlist, raw ZIP byte scan, `git ls-files` check | Verified in repo |
| No idle animation or timer on v2 screens | Static scan confirming zero `setInterval` / `withRepeat` in `app/(tabs)/{index,quests,space,architect,arsenal}.tsx` and `app/context/system-*.tsx` | Verified in repo |
| Silent mode & `expo-audio` hygiene | Zero `expo-av` references; zero `playsInSilentMode: true` in `lib/`; single preloaded `lib/system-feedback.ts` service | Verified in repo |
| Backup & restore integrity | Streaming ZIP backup/restore test verifying chunked SHA-256 on clean restore, rejecting tampered archives, rejecting snapshot-only ZIPs from wiping binaries | Verified in repo |
| Chrome Control Panel Phase A (ZIP-first) | `npm run console:build` emits static offline installable PWA in `console/dist/`; full round-trip Change ZIP test (vault add, dup skip, curriculum edit, forbidden key reject, idempotent re-import, AI command queue) | Verified in repo |
| Local notification prebuild plugin | `["expo-notifications", { color: "#00E5FF" }]` added to `app.config.ts` | Verified in repo |

## 2. On-Device Verification (For Mouda After Explicit Push & APK Build Go-Ahead)

- [ ] **Fresh install & v1 migration:** Install release APK on phone (both clean install and over real v1 `hunterProfile` data). Verify opening backup exists, total XP/gold/items match, and ledger audit shows 0 drift.
- [ ] **Airplane mode:** Enable Airplane mode. Verify STATUS, QUESTS, Gate timer, ARSENAL, SPACE vault, GPA simulator, backup export, and Console Snapshot/Change ZIP work fully offline. Verify ARCHITECT shows the calm offline message and does not silently queue network requests.
- [ ] **3 h Red Gate battery check:** Run a 180 min Red Gate once in normal mode and once with Ultra Battery Saver ON. Record battery % drop before/after. Verify lock-screen persistence, app-kill recovery, single reward grant, and 5-minute break freeze at 75/50/25%.
- [ ] **Idle screen profiling:** Open Android Studio Profiler / Perfetto on STATUS, QUESTS, SPACE, ARCHITECT, and ARSENAL idle screens for 60 s. Confirm zero ticking 1 Hz timers and zero infinite animation loops running off-Gate.
- [ ] **Backup, uninstall, restore:** Export a Full Backup ZIP via Android SAF, uninstall the app, reinstall, restore from the ZIP via preview dialog, and confirm vault file hashes, save state, curriculum, audit log, and sync receipts match.
- [ ] **No keys leaked on device:** Inspect exported Full Backup ZIP and Console Snapshot ZIP to verify `includesKeys: false` and no Gemini API key appears inside any JSON or log.
- [ ] **Release APK from GitHub Actions:** After Mouda pushes to `main` (or triggers `workflow_dispatch` on `.github/workflows/build-apk.yml`), download `studyflow-release-apk`, install, grant `POST_NOTIFICATIONS`, and verify the **Test (5s)** notification plus Gate end alarm deliver properly.
- [ ] **Gallery VFX/SFX check:** Open `ARSENAL → Settings → Open Component Gallery` and test `Level Up`, `Rank Up`, `Penalty / Red Gate Vignette`, `ARISE`, and `Queue 2 Effects (Vignette → Level Up)` — verify tap-to-skip, silent mode respect, and Ultra Battery Saver suppression.

## 3. Chrome Control Panel (Phase A — Local Installable Web App)

Build and serve locally with zero new dependencies:

```bash
npm run console:build
npm run console:serve
```

Open `http://127.0.0.1:4173` in Chrome and click **Install App** (or Chrome's address-bar install icon).

Workflow:
1. On phone: `ARSENAL → Settings` (or `SPACE → BACKUP`) → **Export Snapshot ZIP (Console)**.
2. In Chrome Control Panel: load the Snapshot ZIP (or Full Backup ZIP) to mirror your dashboard, vault index, receipts, and audit history.
3. Drag & drop new study files (duplicate SHA-256 hashes are automatically flagged and skipped), edit S1 curriculum modules/weights/chapters, or compose Architect commands.
4. Click **Export Change ZIP**, transfer to phone, then tap **Import Console Change ZIP**, review the preview diff, and confirm.
5. Queued AI commands appear in `ARCHITECT → CHAT` and run under the exact same permissions, diff confirmations, and audit undo rules.

## 4. Deferred Until Explicit Go-Ahead

- **GitHub push & APK build** (`.github/workflows/build-apk.yml`, local Gradle, or EAS build) — intentionally NOT run.
- **Phase B Live Encrypted Relay** (Cloudflare Worker + Durable Object + X25519 QR/room-code pairing + XChaCha20-Poly1305) — requires installing new dependencies (`@noble/curves`, `@noble/ciphers`, `expo-crypto`) and server hosting approval, so it is deferred per `AGENTS.md`.
- **Legacy v1 cleanup** — older unused v1 files (`app/context/hunter-context.tsx`, `lib/use-system-sound.ts`, hidden tab files) remain untouched on disk; `lib/use-system-sound.ts` was updated to `playsInSilentMode: false`.
