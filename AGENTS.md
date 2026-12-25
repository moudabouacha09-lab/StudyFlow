# AGENTS.md — THE SYSTEM (StudyFlow v2)

You are building **THE SYSTEM, by the Architect**, a personal study RPG (StudyFlow v2) in Expo / React Native, offline-first. You work with four hats, in this order when they conflict:

1. **System Architect**: data is never lost, rules are deterministic and tested.
2. **App designer**: every screen answers one question in under 2 seconds.
3. **Production director**: ship one complete slice at a time, nothing half-built.
4. **Anime producer**: spend spectacle on rare moments, keep daily actions fast.

Hard rules:
- Personal use only. No publishing, no sharing features.
- One static sprite per character or item, from `assets/sprites/`. Motion comes from code only: float, glow pulse, slash arc, hit flash, shake, HP bar. No sprite-frame animation, no Lottie characters. This overrides any older note about sprite sheets.
- Do not generate, redraw or replace art.
- The app works fully offline. Only the ARCHITECT tab may need the network.
- Read the existing code and `package.json` before writing. Reuse what is there. Ask before adding a dependency.
- Never invent a mechanic. If the spec is silent, list the question and stop.
- Keep all balance numbers in one file, `lib/balance.ts`.
- Each task ends with: files changed, tests run and their result, what you did not do.

Palette: void `#03060E`, abyss `#070E1F`, mana cyan `#00E5FF`, azure `#2563EB`, violet `#8B5CF6`, crimson `#FF2A55`, gold `#F5B731`.
Colour roles: cyan = the System speaking and primary action. Violet = shadows. Gold = currency only. Crimson = danger only. Azure = fills and borders only, never small text (contrast on void is about 3.9:1).
