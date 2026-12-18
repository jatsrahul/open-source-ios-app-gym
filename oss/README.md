# Gym: openGym for the Open Source App Store

This repository is **Gym**, a fork of [openGym](https://github.com/DuarteSantos8/openGym) by
Duarte Santos, packaged as a free iPhone app for the
[Open Source App Store](https://github.com/jatsrahul/open-source-app-store). People install it
with SideStore or LiveContainer, signed with their own free Apple ID. There is no App Store and
no paid Apple account.

## What's different from openGym

| Change | Where |
|---|---|
| App name **Gym** and its own bundle ID `io.github.jatsrahul.oss.gym`, so it installs next to openGym | `frontend/capacitor.config.json`, `frontend/ios/App/App.xcodeproj`, `frontend/ios/App/App/Info.plist` |
| A store update card: on start the app reads the store's feed and, when a newer version exists, offers **Update** (SideStore) or **LiveContainer**. Nothing from the phone is sent | `frontend/src/lib/oss-store.js`, `frontend/src/components/StoreUpdateBanner.jsx`, mounted in `frontend/src/App.jsx` |
| Bug reports and the in-app update link point to this repository (`VITE_UPDATE_REPO`) | `frontend/package.json` → `build:mobile:oss` |
| Unsigned `.ipa` build of the iPhone app target only (the Watch app, widgets and Live Activity need a paid Apple account) | `oss/build-ipa.sh`, `oss/app.json` (store listing) |
| openGym's own GitHub workflows are parked, so they never run here | `oss/upstream-github/` |

Everything else is openGym as published at upstream commit `1160bc003c7f568482331a089dcba18e6a472036`.

## Your data

The app runs in openGym's phone mode: no account and no server. Every workout lives in a file in
the app's own storage on the iPhone. **Settings** has **Export backup (JSON)** and **Export as spreadsheet (CSV)** (workouts, body weight and measurements), through the share sheet. It also
imports from Strong, Hevy, FitNotes,
Anneal and Apple Health weight exports. Before deleting the app, export a backup.

Not available in this build: Apple Health, the Apple Watch app, widgets and the Live Activity.
They need entitlements that a free Apple ID can't sign.

## Releasing a new version (maintainers)

1. Change the code, then bump `version` in `frontend/package.json`.
2. Run the checks on the **Cloudflare code runner** first: install, the unit tests (`vitest`),
   the phone web build (`VITE_MOBILE=1 vite build`), shell and workflow lint. GitHub Actions is
   never used to find out whether something compiles.
3. Only when they pass, run **Build and publish app** in the
   [store's repository](https://github.com/jatsrahul/open-source-app-store/actions) with this
   repository's name. The store builds this public code itself, puts the `.ipa` in its releases
   and updates its feed; no token is stored here. Phones see the update the next time the app or
   SideStore opens. This repository has no workflows of its own.

## Licences

- openGym's code and this fork's changes: **GNU AGPL v3.0 or later** ([LICENSE](../LICENSE)).
  This repository is public so that everyone who gets the app can get its source.
- Exercise stills and animations (`catalogue/media/`, 180 px): licensed to openGym by Gym visual,
  **not** under the AGPL. openGym's [NOTICE](../NOTICE.md) allows a non-commercial fork to keep
  the unmodified 180 px media together with its notice. This fork is free and non-commercial; the
  media are unchanged and the notice is kept. Don't reuse them outside this app.
- openGym's App Store exception covers only Duarte Santos's own builds and does not apply here.
- Other third-party notices: [NOTICE.md](../NOTICE.md).
