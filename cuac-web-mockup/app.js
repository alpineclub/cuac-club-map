const byId = id => document.getElementById(id);
const ridgeVideo = byId("ridge-video");
ridgeVideo.addEventListener("playing", () => ridgeVideo.classList.add("is-playing"));
ridgeVideo.addEventListener("error", () => ridgeVideo.classList.remove("is-playing"));

function syncRidgePlayback() {
  if (byId("home").hidden || document.hidden) {
    ridgeVideo.pause();
    return;
  }
  if (!ridgeVideo.hasAttribute("src")) ridgeVideo.src = ridgeVideo.dataset.src;
  ridgeVideo.play().catch(() => ridgeVideo.classList.remove("is-playing"));
}

document.addEventListener("visibilitychange", syncRidgePlayback);

function updateNavigation() {
  const sections = [...document.querySelectorAll("main > section")];
  const active = sections.find(section => "#" + section.id === location.hash) ?? byId("home");
  for (const section of sections) section.hidden = section !== active;
  byId("club-footer").hidden = !active.classList.contains("club-section");
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + active.id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  window.scrollTo({ top: 0, behavior: "instant" });
  syncRidgePlayback();
}
window.addEventListener("hashchange", updateNavigation);
updateNavigation();

// Show placeholder bars while a status line says it is loading.
for (const status of document.querySelectorAll(".club-status")) {
  const sync = () => {
    const loading = status.textContent.includes("불러오는 중");
    if (status.classList.contains("is-loading") && !loading) status.classList.add("is-revealed");
    if (loading) status.classList.remove("is-revealed");
    status.classList.toggle("is-loading", loading);
  };
  new MutationObserver(sync).observe(status, {childList: true, characterData: true, subtree: true});
  sync();
}
