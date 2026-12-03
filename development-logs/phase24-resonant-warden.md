# Phase 24 — Resonant Warden

## Implemented in repository
- A player-assembled neutral guardian using a Sculk block, Sculk Catalyst, Calibrated Sculk Sensor and two Sculk Sensors arranged as opposite arms.
- Awakening consumes one Echo Shard in Survival and binds an owner tag to the spawned guardian.
- The guardian follows its owner, using short-range knockback movement and a catch-up teleport at long distance.
- Echo Shards and Sculk Veins can heal it; successful healing grants Echo Dweller trust.
- A periodic sonic pulse pushes nearby entities in the monster family and applies Slowness and Weakness.
- The implementation deliberately does not claim to suppress or classify all vanilla sculk vibrations.

## Follow-up source correction
- Pulse targets now explicitly exclude the Resonant Warden itself and entities matching the meridian_neutral family, protecting future friendly custom entities if they are also assigned to the monster family.

## Not yet verified in retail Bedrock
- Exact assembly pattern and block-interaction behavior.
- Item consumption and structure restoration after failed spawn.
- Owner following and dimension transitions.
- Healing, trust awards, pulse targeting and multiplayer behavior.
- Whether the Warden's neutral family and visual assets behave as intended on the target client.

Static inspection does not prove retail-client compatibility.