/* Pop Smoke GPS — Leaflet map + OSRM routing + Nominatim geocoding + Web Speech TTS */

const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";
const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

const DEFAULT_CENTER = [40.7128, -74.006]; // NYC fallback
const ANNOUNCE_THRESHOLDS_M = [1609, 805, 150]; // 1mi, 0.5mi, ~500ft
const ARRIVE_THRESHOLD_M = 30;
const SIM_SPEED_MPS = 14; // ~31 mph
const SIM_TICK_MS = 500;

const state = {
  map: null,
  userMarker: null,
  routeLine: null,
  destMarker: null,
  route: null, // OSRM route object
  steps: [], // flattened steps
  activeStepIndex: 1, // steps[activeStepIndex] is the maneuver we're approaching
  announced: {}, // key: `${stepIndex}:${thresholdIdx}` -> true
  navigating: false,
  simTimer: null,
  simCoords: [],
  simIdx: 0,
  watchId: null,
  lastKnownPos: null,
  wakeLock: null,
};

const els = {
  map: document.getElementById("map"),
  searchForm: document.getElementById("search-form"),
  destInput: document.getElementById("destination-input"),
  suggestions: document.getElementById("suggestions"),
  voicePackSelect: document.getElementById("voice-pack-select"),
  panel: document.getElementById("panel"),
  routeSummary: document.getElementById("route-summary"),
  eta: document.getElementById("eta"),
  distTime: document.getElementById("dist-time"),
  startNavBtn: document.getElementById("start-nav-btn"),
  simulateBtn: document.getElementById("simulate-btn"),
  cancelRouteBtn: document.getElementById("cancel-route-btn"),
  navHud: document.getElementById("nav-hud"),
  navIcon: document.getElementById("nav-icon"),
  navInstruction: document.getElementById("nav-instruction"),
  navDistance: document.getElementById("nav-distance"),
  navEta: document.getElementById("nav-eta"),
  navRemaining: document.getElementById("nav-remaining"),
  muteBtn: document.getElementById("mute-btn"),
  stopNavBtn: document.getElementById("stop-nav-btn"),
  packQuickToggle: document.getElementById("pack-quick-toggle"),
  stepsList: document.getElementById("steps-list"),
  locateBtn: document.getElementById("locate-btn"),
  toast: document.getElementById("toast"),
};

// ---------- utils ----------

function toRad(deg) { return (deg * Math.PI) / 180; }

function haversine([lat1, lon1], [lat2, lon2]) {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters) {
  if (meters < 300) return `${Math.round(meters * 3.28084 / 10) * 10} ft`;
  const miles = meters / 1609.344;
  if (miles < 0.15) return `${Math.round(meters * 3.28084 / 10) * 10} ft`;
  return `${miles.toFixed(miles < 10 ? 1 : 0)} mi`;
}

function formatDuration(seconds) {
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h} hr ${m} min`;
}

function formatEta(seconds) {
  const d = new Date(Date.now() + seconds * 1000);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function showToast(msg, ms = 3000) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add("hidden"), ms);
}

function iconFor(type, modifier) {
  if (type === "arrive") return "🏁";
  if (type === "depart") return "⬆️";
  if (type === "roundabout" || type === "rotary") return "🔄";
  const map = {
    "uturn": "↩️",
    "sharp right": "↘️",
    "right": "➡️",
    "slight right": "↗️",
    "straight": "⬆️",
    "slight left": "↖️",
    "left": "⬅️",
    "sharp left": "↙️",
  };
  return map[modifier] || "⬆️";
}

function currentPack() {
  return VOICE_PACKS[els.voicePackSelect.value] || VOICE_PACKS.standard;
}

// ---------- map setup ----------

function initMap(center) {
  state.map = L.map(els.map, { zoomControl: false }).setView(center, 15);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  }).addTo(state.map);

  const userIcon = L.divIcon({ className: "", html: '<div class="user-marker"></div>', iconSize: [22, 22] });
  state.userMarker = L.marker(center, { icon: userIcon }).addTo(state.map);
}

function setUserPosition([lat, lon], { pan = false } = {}) {
  state.lastKnownPos = [lat, lon];
  state.userMarker.setLatLng([lat, lon]);
  if (pan) state.map.panTo([lat, lon]);
}

function locateUser() {
  if (!navigator.geolocation) {
    showToast("Geolocation not supported on this device.");
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const c = [pos.coords.latitude, pos.coords.longitude];
      setUserPosition(c, { pan: true });
      state.map.setView(c, 16);
    },
    () => showToast("Couldn't get your location — check permissions."),
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

// ---------- geocoding ----------

let suggestDebounce = null;

async function geocode(query) {
  const url = `${NOMINATIM_URL}?format=json&q=${encodeURIComponent(query)}&limit=5`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Geocoding failed");
  return res.json();
}

function renderSuggestions(results) {
  els.suggestions.innerHTML = "";
  if (!results.length) {
    els.suggestions.classList.add("hidden");
    return;
  }
  results.forEach((r) => {
    const div = document.createElement("div");
    div.className = "suggestion-item";
    div.textContent = r.display_name;
    div.addEventListener("click", () => {
      els.destInput.value = r.display_name;
      els.suggestions.classList.add("hidden");
      requestRouteTo([parseFloat(r.lat), parseFloat(r.lon)], r.display_name);
    });
    els.suggestions.appendChild(div);
  });
  els.suggestions.classList.remove("hidden");
}

els.destInput.addEventListener("input", () => {
  const q = els.destInput.value.trim();
  clearTimeout(suggestDebounce);
  if (q.length < 3) {
    els.suggestions.classList.add("hidden");
    return;
  }
  suggestDebounce = setTimeout(async () => {
    try {
      const results = await geocode(q);
      renderSuggestions(results);
    } catch {
      /* silent */
    }
  }, 400);
});

document.addEventListener("click", (e) => {
  if (!els.searchForm.contains(e.target)) els.suggestions.classList.add("hidden");
});

els.searchForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = els.destInput.value.trim();
  if (!q) return;
  try {
    const results = await geocode(q);
    if (!results.length) {
      showToast("No results found.");
      return;
    }
    els.suggestions.classList.add("hidden");
    requestRouteTo([parseFloat(results[0].lat), parseFloat(results[0].lon)], results[0].display_name);
  } catch {
    showToast("Search failed — check your connection.");
  }
});

// ---------- routing ----------

async function requestRouteTo(destLatLon, label) {
  if (!state.lastKnownPos) {
    showToast("Getting your location first…");
    await new Promise((resolve) => {
      if (!navigator.geolocation) return resolve();
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserPosition([pos.coords.latitude, pos.coords.longitude]);
          resolve();
        },
        () => resolve(),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }
  const origin = state.lastKnownPos || DEFAULT_CENTER;
  const url = `${OSRM_URL}/${origin[1]},${origin[0]};${destLatLon[1]},${destLatLon[0]}?overview=full&geometries=geojson&steps=true`;

  showToast("Finding route…", 1500);
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data.code !== "Ok" || !data.routes || !data.routes.length) {
      showToast("No route found.");
      return;
    }
    loadRoute(data.routes[0], destLatLon, label);
  } catch {
    showToast("Routing failed — check your connection.");
  }
}

function loadRoute(route, destLatLon, label) {
  clearRoute();
  state.route = route;
  state.steps = route.legs.flatMap((leg) => leg.steps);
  state.activeStepIndex = 1;
  state.announced = {};

  const latlngs = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  state.routeLine = L.polyline(latlngs, { color: "#37e07a", weight: 6, opacity: 0.9 }).addTo(state.map);

  const destIcon = L.divIcon({ className: "", html: '<div class="smoke-marker">💨</div>', iconSize: [26, 26] });
  state.destMarker = L.marker(destLatLon, { icon: destIcon }).addTo(state.map);

  state.map.fitBounds(state.routeLine.getBounds(), { padding: [60, 60] });

  els.eta.textContent = `Arrive ${formatEta(route.duration)}`;
  els.distTime.textContent = `${formatDistance(route.distance)} · ${formatDuration(route.duration)}`;
  els.routeSummary.classList.remove("hidden");
  els.navHud.classList.add("hidden");
  els.panel.classList.remove("collapsed");

  renderStepsList();
  showToast(label ? `Route to ${truncate(label, 40)}` : "Route ready.");
}

function truncate(s, n) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }

function renderStepsList() {
  els.stepsList.innerHTML = "";
  state.steps.forEach((step, i) => {
    const li = document.createElement("li");
    li.className = "step-item";
    const { type, modifier } = step.maneuver;
    const distUntil = i > 0 ? state.steps[i - 1].distance : 0;
    const pack = currentPack();
    const text = pack.instruction(step, formatDistance(distUntil));
    li.innerHTML = `
      <div class="step-icon">${iconFor(type, modifier)}</div>
      <div class="step-text-wrap">
        <div>${text}</div>
        ${i > 0 ? `<div class="step-dist">${formatDistance(distUntil)}</div>` : ""}
      </div>`;
    els.stepsList.appendChild(li);
  });
}

function clearRoute() {
  if (state.routeLine) { state.map.removeLayer(state.routeLine); state.routeLine = null; }
  if (state.destMarker) { state.map.removeLayer(state.destMarker); state.destMarker = null; }
  state.route = null;
  state.steps = [];
  stopNavigation();
  els.routeSummary.classList.add("hidden");
  els.stepsList.innerHTML = "";
  els.panel.classList.add("collapsed");
}

els.cancelRouteBtn.addEventListener("click", clearRoute);

// ---------- navigation ----------

function startNavigation() {
  if (!state.route) return;
  state.navigating = true;
  document.getElementById("app").classList.add("driving");
  els.routeSummary.classList.add("hidden");
  els.navHud.classList.remove("hidden");
  els.panel.classList.add("collapsed");
  requestWakeLock();

  const pack = currentPack();
  TTS.setPack(els.voicePackSelect.value);
  TTS.speak(pack.depart());
  updatePackQuickToggle();

  if (navigator.geolocation) {
    state.watchId = navigator.geolocation.watchPosition(
      (pos) => handlePositionUpdate([pos.coords.latitude, pos.coords.longitude]),
      () => {},
      { enableHighAccuracy: true }
    );
  }
  updateNavHud();
}

function stopNavigation() {
  state.navigating = false;
  document.getElementById("app").classList.remove("driving");
  if (state.watchId != null) { navigator.geolocation.clearWatch(state.watchId); state.watchId = null; }
  stopSimulation();
  releaseWakeLock();
  els.navHud.classList.add("hidden");
  if (state.route) els.routeSummary.classList.remove("hidden");
}

els.startNavBtn.addEventListener("click", startNavigation);
els.stopNavBtn.addEventListener("click", () => {
  stopNavigation();
  TTS.speak("Navigation ended.");
});

els.muteBtn.addEventListener("click", () => {
  const muted = !TTS.isMuted();
  TTS.setMuted(muted);
  els.muteBtn.textContent = muted ? "🔇" : "🔊";
});

function updatePackQuickToggle() {
  const pack = currentPack();
  els.packQuickToggle.textContent = `🎙️ ${pack.label}`;
}

els.voicePackSelect.addEventListener("change", () => {
  TTS.setPack(els.voicePackSelect.value);
  updatePackQuickToggle();
  if (state.navigating) updateNavHud();
  else if (state.steps.length) renderStepsList();
});

els.packQuickToggle.addEventListener("click", () => {
  const keys = Object.keys(VOICE_PACKS);
  const nextIdx = (keys.indexOf(els.voicePackSelect.value) + 1) % keys.length;
  els.voicePackSelect.value = keys[nextIdx];
  els.voicePackSelect.dispatchEvent(new Event("change"));
  showToast(`Voice: ${currentPack().label}`, 1500);
});

// ---------- screen wake lock (keep the display on while driving) ----------

async function requestWakeLock() {
  if (!("wakeLock" in navigator)) return;
  try {
    state.wakeLock = await navigator.wakeLock.request("screen");
  } catch {
    /* not fatal — e.g. low battery mode can deny this */
  }
}

function releaseWakeLock() {
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.navigating && !state.wakeLock) {
    requestWakeLock();
  }
});

function handlePositionUpdate(latlon) {
  setUserPosition(latlon, { pan: state.navigating });
  if (!state.navigating || !state.steps.length) return;

  const pack = currentPack();

  if (state.activeStepIndex >= state.steps.length) {
    finishNavigation();
    return;
  }

  const targetStep = state.steps[state.activeStepIndex];
  const target = targetStep.maneuver.location; // [lon, lat]
  const dist = haversine(latlon, [target[1], target[0]]);

  // arrival check
  if (targetStep.maneuver.type === "arrive" && dist < ARRIVE_THRESHOLD_M) {
    finishNavigation();
    return;
  }

  if (dist < ARRIVE_THRESHOLD_M) {
    TTS.speak(pack.nowInstruction(targetStep));
    state.activeStepIndex += 1;
    state.announced = {};
    updateNavHud();
    return;
  }

  ANNOUNCE_THRESHOLDS_M.forEach((threshold, tIdx) => {
    const key = `${state.activeStepIndex}:${tIdx}`;
    if (!state.announced[key] && dist <= threshold) {
      state.announced[key] = true;
      const full = pack.instruction(targetStep, formatDistance(dist));
      TTS.speak(full);
    }
  });

  updateNavHud(dist);
}

function updateNavHud(distOverride) {
  if (!state.steps.length || state.activeStepIndex >= state.steps.length) return;
  const step = state.steps[state.activeStepIndex];
  const pos = state.lastKnownPos || DEFAULT_CENTER;
  const dist = distOverride != null ? distOverride : haversine(pos, [step.maneuver.location[1], step.maneuver.location[0]]);

  els.navIcon.textContent = iconFor(step.maneuver.type, step.maneuver.modifier);
  els.navInstruction.textContent = stripLeadingDistance(currentPack().instruction(step, formatDistance(dist)));
  els.navDistance.textContent = formatDistance(dist);

  const remainingSteps = state.steps.slice(state.activeStepIndex);
  const remainingDist = remainingSteps.reduce((sum, s) => sum + s.distance, 0) + dist;
  const remainingDur = state.route
    ? (remainingDist / state.route.distance) * state.route.duration
    : 0;
  els.navEta.textContent = `ETA ${formatEta(remainingDur)}`;
  els.navRemaining.textContent = `${formatDistance(remainingDist)} · ${formatDuration(remainingDur)}`;
}

function stripLeadingDistance(text) {
  return text.replace(/^In [^,]+,\s*/i, (m) => m[0].toUpperCase() + m.slice(1));
}

function finishNavigation() {
  const pack = currentPack();
  TTS.speak(pack.arrival ? pack.arrival() : "You have arrived.");
  showToast("You've arrived! 🏁");
  stopNavigation();
  clearRoute();
}

// ---------- simulation ----------

function startSimulation() {
  if (!state.route) return;
  stopSimulation();
  state.simCoords = state.route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  state.simIdx = 0;
  state.navigating = true;
  state.activeStepIndex = 1;
  state.announced = {};

  document.getElementById("app").classList.add("driving");
  els.routeSummary.classList.add("hidden");
  els.navHud.classList.remove("hidden");
  els.panel.classList.add("collapsed");
  requestWakeLock();

  const pack = currentPack();
  TTS.setPack(els.voicePackSelect.value);
  TTS.speak(pack.depart());
  updatePackQuickToggle();

  state.simTimer = setInterval(stepSimulation, SIM_TICK_MS);
}

function stepSimulation() {
  if (state.simIdx >= state.simCoords.length - 1) {
    handlePositionUpdate(state.simCoords[state.simCoords.length - 1]);
    return;
  }
  const metersPerTick = SIM_SPEED_MPS * (SIM_TICK_MS / 1000);
  let remaining = metersPerTick;
  while (remaining > 0 && state.simIdx < state.simCoords.length - 1) {
    const a = state.simCoords[state.simIdx];
    const b = state.simCoords[state.simIdx + 1];
    const segLen = haversine(a, b) || 0.0001;
    if (segLen > remaining) {
      const frac = remaining / segLen;
      state.simCoords[state.simIdx] = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
      remaining = 0;
    } else {
      remaining -= segLen;
      state.simIdx += 1;
    }
  }
  handlePositionUpdate(state.simCoords[state.simIdx]);
}

function stopSimulation() {
  if (state.simTimer) { clearInterval(state.simTimer); state.simTimer = null; }
}

els.simulateBtn.addEventListener("click", startSimulation);
els.locateBtn.addEventListener("click", locateUser);

// ---------- panel drag-to-expand (mobile) ----------

document.getElementById("panel-handle").addEventListener("click", () => {
  els.panel.classList.toggle("collapsed");
});

// ---------- boot ----------

function boot() {
  initMap(DEFAULT_CENTER);
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c = [pos.coords.latitude, pos.coords.longitude];
        setUserPosition(c);
        state.map.setView(c, 15);
      },
      () => showToast("Using default map location — enable location for live GPS."),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }
  TTS.setPack(els.voicePackSelect.value);
  updatePackQuickToggle();
}

boot();
