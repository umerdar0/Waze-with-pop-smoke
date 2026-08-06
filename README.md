# Pop Smoke GPS 💨

A Waze-style, turn-by-turn GPS navigation app for the browser — with a
**"Pop Smoke" voice pack**: hype, tactical-radio-style spoken directions,
generated live with your browser's built-in text-to-speech. (It's a stylized
phrasing + pitch/rate pack, not a synthesized voice of any real person.)

## Features

- Live map (Leaflet + OpenStreetMap tiles)
- Destination search with autocomplete (OpenStreetMap Nominatim geocoding)
- Turn-by-turn routing (OSRM public routing API)
- Real GPS tracking via the browser Geolocation API
- A **Simulate** mode that drives the route for you — handy for testing
  without moving your device
- Two voice packs, switchable anytime:
  - **Standard** — normal, calm turn-by-turn narration
  - **Pop Smoke 💨** — hyped, tactical-radio-style phrasing ("Pop smoke!
    Hard left in 500 feet — move, move, move!")
- Spoken + on-screen turn-by-turn HUD with distance, ETA, and remaining time
- Mute toggle, cancel/end navigation, recenter-on-me button
- Installable as a home-screen app (PWA) — launches full-screen, no browser
  chrome, with its own icon
- **Drive Mode**: once navigation starts, the search bar hides and the HUD
  blows up into a big, glanceable card (giant distance/instruction, big tap
  targets) sized for a phone mounted in a car — including a compact layout
  for short/landscape mounts
- Keeps the screen awake while navigating (Screen Wake Lock API, where
  supported)

No API keys, build step, or backend required — it's static HTML/CSS/JS.

## Using it in the car

This is **not** an Apple CarPlay app — CarPlay only runs native iOS apps
built with Apple's CarPlay framework, and Apple has to individually approve
a CarPlay entitlement for navigation apps before they'll run on real
hardware. That's a from-scratch native Swift/Xcode project, which isn't
buildable or testable from this environment.

What this app does instead: it works well as a **mounted-phone app**. On
iPhone, open it in Safari, tap **Share → Add to Home Screen** (the app will
prompt you) to get a real home-screen icon that launches full-screen. Once
you start navigating, it switches to Drive Mode automatically.

## Running it

Any static file server works. For example:

```bash
# Python
python3 -m http.server 8080

# Node (npx, no install needed)
npx serve .
```

Then open `http://localhost:8080` in your browser. Location access needs to
be granted, and (outside of `localhost`) most browsers require **HTTPS** for
Geolocation to work.

## How it works

- **Geocoding**: destination search hits Nominatim
  (`nominatim.openstreetmap.org`) — OpenStreetMap's free geocoder.
- **Routing**: routes come from the public OSRM demo server
  (`router.project-osrm.org`), which returns turn-by-turn steps as GeoJSON.
- **Voice**: `js/voices.js` maps each OSRM maneuver (turn, roundabout, merge,
  fork, arrive, etc.) to phrasing for each voice pack. `js/tts.js` sends that
  text to the browser's `SpeechSynthesis` API, with rate/pitch tuned per
  pack.
- **Navigation**: `js/app.js` tracks your position (real GPS or the
  simulator), measures distance to the next maneuver, and announces it at
  ~1 mile, ~0.5 mile, and ~500 ft out, plus a final cue right as you reach it.
- **Install/PWA**: `manifest.webmanifest` + `sw.js` (service worker, caches
  the app shell only — live data always hits the network) + `js/pwa.js`
  (registers the service worker and shows the iOS "Add to Home Screen" hint).

## Notes / limits

- The public Nominatim and OSRM demo servers are rate-limited and meant for
  light/demo use — for production traffic, self-host them or use a paid
  provider (Mapbox, Google, etc.) instead.
- `SpeechSynthesis` voice quality/availability depends on the browser and OS.
- This is a from-scratch client-side app — there's no user tracking, saved
  history, or server component.
