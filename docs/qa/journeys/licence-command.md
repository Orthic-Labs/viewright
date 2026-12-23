# The owner's licence command refuses without its token and never shows it

Covers: none · Platforms: Mac, Windows

This runs the real command, not the app. No licence is made: step 1 has no token, and step 2 talks to a closed port on this computer. Never use the real token here.

Command: `node <rightkit>/packages/license/scripts/mint-license.mjs --product viewright --server http://127.0.0.1:1 --tiers '{"personal":{"seats":1,"sku":"VR-PERSONAL"}}'`

| Step | Do | Expected |
|---|---|---|
| 1 | Run it with `RIGHTAPPS_ADMIN_TOKEN` not set. | Exit code 1. The last line reads `RIGHTAPPS_ADMIN_TOKEN is required`. |
| 2 | Set `RIGHTAPPS_ADMIN_TOKEN` to a fresh random value, for example from `uuidgen`, and run it again. | The exit code is not 0. The random value is nowhere in the output. |

Last run: 23 December 2026, Mac, both steps pass (RightKit `0c37479a0`). Windows: not run.
