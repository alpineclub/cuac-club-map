const places = [
  { id: "ridge", name: "무등산 증심사 코스", type: "산행", photo: "trail", visits: 3, rating: 4.3, reviews: 3, note: "집결지에 모이기 편하고 숲길이 길어 여유 있게 걷기 좋았다." },
  { id: "gym", name: "광주 실내 클라이밍장", type: "클라이밍", photo: "gym", visits: 2, rating: 4.6, reviews: 2, note: "난이도별 문제가 골고루 있어 처음 온 사람도 함께하기 편했다." },
  { id: "crag", name: "광주 근교 야외 암장", type: "암벽등반", photo: "crag", visits: 1, rating: 4.2, reviews: 1, note: "다음 방문에도 차량 배치를 먼저 정해두면 이동이 수월하다." }
];

const activities = [
  { title: "무등산 숲길 산행", date: "12월 13일", people: 8, place: "ridge", note: "증심사에서 모여 숲길을 걸었다. 다음에는 집결지 지도 링크를 공지에 함께 올린다.", album: true },
  { title: "실내 볼더링 모임", date: "12월 6일", people: 6, place: "gym", note: "처음 온 동아리원과 쉬운 문제부터 함께 풀었다. 신청 때 신발 사이즈를 미리 받기로 했다.", album: true },
  { title: "야외 암벽등반", date: "11월 29일", people: 5, place: "crag", note: "차량으로 함께 이동했다. 다음에는 참석 인원이 정해지는 대로 이동편을 맞춘다.", album: true },
  { title: "무등산 주말 산행", date: "11월 22일", people: 7, place: "ridge", note: "증심사 입구에서 모였다." },
  { title: "클라이밍 기본 자세 연습", date: "11월 15일", people: 4, place: "gym", note: "초보자를 포함해 각자 익숙한 난이도에서 연습했다." },
  { title: "무등산 가을 산행", date: "11월 8일", people: 9, place: "ridge", note: "다음 산행 때도 같은 장소에서 집결하기로 했다." }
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

function renderActivities(filter) {
  const matching = activities.filter(activity => filter === "전체" || getPlace(activity.place).type === filter);
  const cards = matching.map(activity => {
    const place = getPlace(activity.place);
    const metadata = activity.date + ' · ' + place.type + ' · ' + activity.people + '명';
    return button("card", image(place) + '<span class="card-copy"><small>' + metadata + '</small><strong>' + activity.title + '</strong></span>', () => {
      openDetail(activity.title, place, '<p>' + metadata + ' · ' + place.name + '</p><p>' + activity.note + '</p>');
    });
  });
  byId("activity-list").replaceChildren(...cards);
  for (const element of byId("activity-filters").children) element.setAttribute("aria-pressed", String(element.textContent === filter));
}

for (const filter of ["전체", "산행", "클라이밍", "암벽등반"]) {
  byId("activity-filters").append(button("", filter, () => renderActivities(filter)));
}
renderActivities("전체");

function renderPlaces() {
  const field = byId("place-sort").value;
  const sorted = [...places].sort((a, b) => b[field] - a[field]);
  byId("place-list").replaceChildren(...sorted.map(place => {
    const score = place.rating.toFixed(1) + ' / 5';
    const markup = '<span><small>' + place.type + '</small><strong>' + place.name + '</strong></span>'
      + '<span class="visits">방문 ' + place.visits + '회</span>'
      + '<span class="rating"><strong>' + score + '</strong><small>평가 ' + place.reviews + '건</small></span>';
    return button("place", markup, () => {
      const visits = activities.filter(activity => activity.place === place.id);
      openDetail(place.name, place, '<p>방문 ' + place.visits + '회 · ' + score + ' · 평가 ' + place.reviews
        + '건</p><p>' + place.note + '</p><ul>' + visits.map(activity => '<li>' + activity.date + ' · ' + activity.title + '</li>').join("") + '</ul>');
    });
  }));
}
byId("place-sort").addEventListener("change", renderPlaces);
renderPlaces();

byId("photo-list").replaceChildren(...activities.filter(activity => activity.album).map(activity => {
  const place = getPlace(activity.place);
  return button("photo", image(place) + '<strong>' + activity.title + '</strong>', () => {
    openDetail(activity.title, place, '<p>' + activity.date + ' · ' + place.type + ' · 시안 이미지</p>');
  });
}));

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
  document.querySelector("footer").hidden = active.id === "home";
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + active.id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  window.scrollTo({ top: 0, behavior: "instant" });
  syncRidgePlayback();
}
window.addEventListener("hashchange", updateNavigation);
updateNavigation();
