# Phase 30 — Herobrine Part 2 + Install Checklist

## Implemented
- Extended `behavior_pack/scripts/herobrine.js` with:
  - **Creative Godbreaker**: attacking Herobrine in Creative freezes the player mid-air with Void Choke, strips Creative to Survival, deals 500 void damage, and locks Creative mode **only for that player** for 48 real-world hours (`meridian:creative_locked_until`), enforced via `playerGameModeChange` and periodic scan.
  - **Anti-Cheat Firewall**: chat-intercept (`!kill`, `!tp`, `!give` / typed `/kill`, `/tp`, `/give`) plus custom test commands `/meridian:test_kill`, `/meridian:test_tp`, `/meridian:test_give` implementing `/kill` reflect + 10-hour cheat lock, `/tp` inversion, and `/give` dead-sculk corruption. *(Documented honestly: Bedrock does not allow Script API addons to intercept native C++ engine slash commands before execution.)*
  - **Death & Resurrection Loop**: dissolves clones, drops `meridian:heart_of_herobrine`, broadcasts `"You kept the world spinning. For now."`, clears `herobrine_alive`/`herobrine_in_combat`, and calls `setAbyssConquered(true)` to unlock Reinforced Deepslate harvesting with the Abyssalite Pickaxe. Seamlessly pairs with `hollow_receptacle.js` to reset Herobrine and wipe the Broken Survivor's memory.
- Added complete install & test checklist at `docs/INSTALL_AND_TEST.md`.
- Bumped both BP and RP manifests to `1.1.0`.
