# Checks for the on-device AI chat (Gym 1.4.8)

Run before committing, never on GitHub Actions. Date of the runs: 2026-12-18.

## Local (Node v22.23.5)

| Check | Result |
|---|---|
| `cd frontend && npm ci` | ok |
| `npx vitest run src/App. src/lib/oss src/components/OssAiChat.test.jsx` (every App.* test, the store card's `oss-store` test and the new AI tests) | 13 files, 94 tests passed |
| New tests: `oss-ai-tools` (33: every tool against the real store), `oss-ai-chat` (14: valid action, confirm, apply, undo, invalid action, non-JSON answer), `OssAiChat.test.jsx` (10: sheet, cards, charts, "Get AI Engine"), `App.oss-ai.test.jsx` (8: the button only in the store's phone build), `oss-ai-tools-export` (4: `oss/tools.json` is current) | all passed |
| Whole suite `npx vitest run` | 1029 of 1031 files, 11976 of 11980 tests passed. The 3 failures also fail on the commit before this change (`StreakCalendar.test.jsx` x2, `rest-alert.native.test.js` wants `.github/workflows/ios.yml`, which the fork parks): not caused by this change |
| `npm run typecheck` | ok |
| `node scripts/export-ai-tools.mjs --check` | oss/tools.json up to date |
| Phone web build with the store env (`VITE_MOBILE=1 VITE_UPDATE_REPO=... VITE_OSS_BUNDLE_ID=... VITE_OSS_STORE_SOURCE=... VITE_OSS_STORE_PAGE=... npx vite build`, i.e. `build:mobile:oss` without `cap sync`) | built; `OssAiLayer-*.js` and `.css` chunks present; `scripts/check-bundle-syntax.mjs dist`: every chunk runs on Safari 15.5 |
| Web build without the store env, and a phone build without `VITE_OSS_STORE_SOURCE` | built; no AI chunk, no `ossaiengine` string in either |
| `bash -n oss/build-ipa.sh`, `oss/app.json` parses | ok |
| Headless Chromium at iPhone size (393x852 @2x) against the store build, with a fake "available" AI | 5 screenshots in `oss/screenshots/`, read and polished |

## Cloudflare code runner (personal account, fresh Linux container, Node v22.23.4, 1 CPU, 4 GB)

Upstream openGym at `1160bc003c7f568482331a089dcba18e6a472036` (shallow, blobless, sparse without
`/catalogue/media/`), then `git diff 1160bc00 HEAD --binary` of this repository (the earlier fork
changes included, screenshots left out) applied as a patch.

| Step | Result |
|---|---|
| Patch applied (44 paths), version | 1.4.8 |
| `npm ci` | ok |
| `npx vitest run src/App. src/lib/oss src/components/OssAiChat.test.jsx` | 13 files, 94 tests passed |
| `node scripts/export-ai-tools.mjs --check` | up to date |
| Phone web build with the store env | built in 13 s; `OssAiLayer-*` chunks present |
| Web build without the store env | built in 13 s; 0 AI chunks |
| Total | 131 s |

Not run here (needs macOS/Xcode and the native plugin): `cap sync`, `xcodebuild`, the unsigned `.ipa`.
