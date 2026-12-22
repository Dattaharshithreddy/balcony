# Balcony
Watch movies with friends who live somewhere else. Everyone opens the movie on **their own** streaming account inside the app; Balcony keeps play, pause and seek in step, with chat, voice and video calls alongside.

- No video is copied, recorded or re-streamed. Only messages like "play at 42:10" travel between phones.
- Messages are end-to-end encrypted with a key made from the ticket code, and pass through public MQTT relays.
- Calls go phone to phone (WebRTC). Some mobile networks block that; add a TURN server in Settings.

`assets/ui` is the app screen, `assets/player.js` controls the video on the streaming page, `MainActivity.kt` joins the two.
Push to build; the APK appears under Releases.
