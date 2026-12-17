const places = [
  { id: "ridge", name: "무등산 증심사 코스", type: "산행", photo: "trail", visits: 3, rating: 4.3, reviews: 3, note: "집결지에 모이기 편하고 숲길이 길어 여유 있게 걷기 좋았다." },
  { id: "gym", name: "광주 실내 클라이밍장", type: "클라이밍", photo: "gym", visits: 2, rating: 4.6, reviews: 2, note: "난이도별 문제가 골고루 있어 처음 온 사람도 함께하기 편했다." },
  { id: "crag", name: "광주 근교 야외 암장", type: "암벽등반", photo: "crag", visits: 1, rating: 4.2, reviews: 1, note: "다음 방문에도 차량 배치를 먼저 정해두면 이동이 수월하다." }
];

const byId = id => document.getElementById(id);
const getPlace = id => places.find(place => place.id === id);
const dialog = byId("detail");
const image = place => '<span class="visual visual-' + place.photo + '" aria-hidden="true"></span>';
const button = (className, markup, onClick) => {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.innerHTML = markup;
  element.addEventListener("click", onClick);
  return element;
};

function openDetail(title, place, body) {
  byId("detail-content").innerHTML = image(place) + '<div class="detail-copy"><h2 id="detail-title">' + title + '</h2>' + body + '</div>';
  dialog.showModal();
}

function renderPlaces() {
  const field = byId("place-sort").value;
  const sorted = [...places].sort((a, b) => b[field] - a[field]);
  byId("place-list").replaceChildren(...sorted.map(place => {
    const score = place.rating.toFixed(1) + ' / 5';
    const markup = '<span><small>' + place.type + '</small><strong>' + place.name + '</strong></span>'
      + '<span class="visits">방문 ' + place.visits + '회</span>'
      + '<span class="rating"><strong>' + score + '</strong><small>평가 ' + place.reviews + '건</small></span>';
    return button("place", markup, () => {
      openDetail(place.name, place, '<p>' + place.note + '</p>');
    });
  }));
}
byId("place-sort").addEventListener("change", renderPlaces);
renderPlaces();

for (const pin of document.querySelectorAll("[data-place]")) {
  pin.addEventListener("click", () => {
    const place = getPlace(pin.dataset.place);
    openDetail(place.name, place, '<p>방문 ' + place.visits + '회 · 평점 ' + place.rating.toFixed(1) + ' / 5</p><p>' + place.note + '</p>');
  });
}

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
  document.querySelector("footer").hidden = active.id === "home" || active.id === "activities";
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + active.id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  window.scrollTo({ top: 0, behavior: "instant" });
  syncRidgePlayback();
}
window.addEventListener("hashchange", updateNavigation);
updateNavigation();
