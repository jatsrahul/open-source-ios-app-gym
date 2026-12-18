// Open Source App Store build only: the on-device AI chat (components/OssAiLayer.jsx, mounted in
// App.jsx). It exists in the sideloaded iPhone app, i.e. the phone build made with
// VITE_OSS_STORE_SOURCE (the same switch as the store update card, lib/oss-store.js). The web
// app, the server build and upstream openGym's store apps fold all of it away to nothing.
/** Whether a build env is the store's phone build. */
export const ossAiEnabled = env => !!env && env.VITE_MOBILE === '1' && !!env.VITE_OSS_STORE_SOURCE
export const OSS_AI = ossAiEnabled(import.meta.env || {})
