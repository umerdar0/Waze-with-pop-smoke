/* PWA bootstrap: service worker registration + iOS "Add to Home Screen" hint. */

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

(function iosInstallHint() {
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  if (isStandalone || !isIos) return;
  if (localStorage.getItem("popsmoke_install_hint_dismissed") === "1") return;

  const banner = document.getElementById("install-banner");
  const closeBtn = document.getElementById("install-banner-close");
  if (!banner) return;

  setTimeout(() => banner.classList.remove("hidden"), 1500);
  closeBtn.addEventListener("click", () => {
    banner.classList.add("hidden");
    localStorage.setItem("popsmoke_install_hint_dismissed", "1");
  });
})();
