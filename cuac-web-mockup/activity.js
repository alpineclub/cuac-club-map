(() => {
  const get = id => document.getElementById(id);
  const detail = get("detail");
  const editor = get("activity-editor");
  const form = get("activity-form");
  const filters = ["전체", "산행", "클라이밍", "암벽등반", "행사·대회", "기타"];
  const endpoint = document.querySelector('meta[name="activity-store"]')?.content;
  const fields = ["title", "date", "type", "place", "photo", "note"];
  let photoStatus = "loading";
  let rows = [], filter = "전체", managing = false, edited = null, busy = false;

  function node(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  }
  function photo(row) {
    const image = node("span", "visual activity-image");
    if (/^https:\/\//.test(row.photo)) {
      const img = node("img");
      img.src = row.photo;
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => img.remove(), {once:true});
      image.append(img);
    }
    return image;
  }
  function showDetail(row, gallery = null, index = 0) {
    const title = node("h2", "", row.title);
    title.id = "detail-title";
    const copy = node("div", "detail-copy");
    copy.append(title, node("p", "", row.date + " · " + row.type + " · " + row.place));
    if (row.note) copy.append(node("p", "activity-note", row.note));
    const container = get("detail-content");
    container.replaceChildren();
    if (row.photo) {
      const visual = photo(row);
      if (gallery) visual.classList.add("full-photo");
      container.append(visual);
    }
    container.append(copy);
    if (gallery && gallery.length > 1) {
      const controls = node("div", "gallery-controls");
      const count = node("span", "", (index + 1) + " / " + gallery.length);
      count.setAttribute("aria-live", "polite");
      for (const [step, label] of [[-1, "이전 사진"], [1, "다음 사진"]]) {
        const arrow = node("button", "club-button", label);
        arrow.type = "button";
        arrow.dataset.galleryStep = step;
        arrow.disabled = !gallery[index + step];
        arrow.onclick = () => {
          showDetail(gallery[index + step], gallery, index + step);
          (detail.querySelector('[data-gallery-step="' + step + '"]:enabled') ?? detail.querySelector(".close")).focus();
        };
        controls.append(arrow);
      }
      controls.insertBefore(count, controls.lastChild);
      container.append(controls);
    }
    if (!detail.open) detail.showModal();
  }
  function card(row, featured = false) {
    const tile = node("button", featured ? "activity-feature-card" : "activity-row");
    tile.type = "button";
    const copy = node("span", "activity-copy");
    copy.append(node("small", "", row.date + " · " + row.type), node("strong", "", row.title),
      node("span", "activity-place", row.place));
    if (featured || managing) copy.append(node("span", "activity-feature-action", managing ? "수정·삭제" : "활동 기록 보기"));
    tile.append(photo(row), copy);
    tile.onclick = () => managing ? edit(row) : showDetail(row);
    return tile;
  }
  function render() {
    const source = rows.toSorted((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const [latest, ...older] = source;
    get("activity-feature").replaceChildren(latest ? card(latest, true) : node("p", "activity-empty", "등록된 활동이 없습니다."));
    const months = new Map();
    for (const row of older.filter(row => filter === "전체" || row.type === filter)) {
      const month = row.date.slice(0,7);
      if (!months.has(month)) months.set(month, []);
      months.get(month).push(row);
    }
    get("activity-list").replaceChildren(...[...months].map(([month, entries]) => {
      const section = node("section", "activity-month");
      const [year, num] = month.split("-");
      const list = node("ul", "activity-month-list");
      for (const entry of entries) {
        const li = node("li"); li.append(card(entry)); list.append(li);
      }
      section.append(node("h4", "", year + "년 " + Number(num) + "월"), list);
      return section;
    }));
    if (!months.size) get("activity-list").append(node("p", "activity-empty", "표시할 이전 활동이 없습니다."));
    for (const chip of get("activity-filters").children) chip.setAttribute("aria-pressed", String(chip.textContent === filter));
    renderPhotos(source);
  }
  function renderPhotos(source = rows) {
    const type = get("photo-filter").value;
    const year = get("photo-year").value;
    const photos = source.filter(row => /^https:\/\//.test(row.photo) &&
        (type === "전체" || row.type === type) && (!year || row.date.startsWith(year + "-")))
      .toSorted((a,b) => b.date.localeCompare(a.date));
    if (photoStatus === "ready") get("photo-status").textContent = photos.length ? "" :
      type === "전체" && !year ? "등록된 활동 사진이 없습니다." : "조건에 맞는 사진이 없습니다.";
    get("photo-list").replaceChildren(...photos.map((row, index) => {
      const tile = node("button", "photo");
      tile.type = "button";
      tile.append(photo(row), node("strong", "", row.title), node("small", "", row.date + " · " + row.type));
      tile.onclick = () => showDetail(row, photos, index);
      return tile;
    }));
  }
  for (const label of filters) {
    const option = node("option", "", label);
    get("photo-filter").append(option);
  }
  get("photo-filter").onchange = () => renderPhotos();
  get("photo-year").onchange = () => renderPhotos();
  detail.addEventListener("keydown", event => {
    const step = {ArrowLeft:-1, ArrowRight:1}[event.key];
    if (!step) return;
    const control = detail.querySelector('[data-gallery-step="' + step + '"]:enabled');
    if (control) {
      event.preventDefault();
      control.click();
    }
  });
  for (const label of filters) {
    const chip = node("button", "", label);
    chip.type = "button";
    chip.onclick = () => { filter = label; render(); };
    get("activity-filters").append(chip);
  }
  async function request(body) {
    if (!endpoint) throw Error("공유 저장소 연결이 필요합니다.");
    const url = new URL(endpoint);
    const settings = {signal: AbortSignal.timeout(20000)};
    if (body) Object.assign(settings, {method:"POST", body:JSON.stringify(body)});
    else url.searchParams.set("v", Date.now());
    const response = await fetch(url, settings);
    if (!response.ok) throw Error("저장소에 연결할 수 없습니다.");
    const data = await response.json();
    if (data.error) throw Error(data.error);
    return data;
  }
  async function load() {
    rows = (await request()).rows;
    photoStatus = "ready";
    const yearSelect = get("photo-year");
    const selected = yearSelect.value;
    const years = [...new Set(rows.filter(row => /^https:\/\//.test(row.photo))
      .map(row => row.date.slice(0, 4)))].sort().reverse();
    yearSelect.replaceChildren(new Option("전체", ""), ...years.map(year => new Option(year + "년", year)));
    yearSelect.value = years.includes(selected) ? selected : "";
    render();
  }
  function edit(row) {
    edited = row;
    form.reset();
    if (row) for (const key of fields) form.elements[key].value = row[key] || "";
    get("activity-editor-title").textContent = row ? "활동 수정" : "활동 추가";
    get("activity-remove").hidden = !row;
    get("activity-error").textContent = "";
    editor.showModal();
  }
  async function save(action) {
    if (busy) return;
    busy = true;
    const buttons = [...form.querySelectorAll("button")];
    for (const button of buttons) button.disabled = true;
    try {
      const body = Object.fromEntries(new FormData(form));
      await request({...body, action, id:edited?.id, version:edited?.version});
      editor.close();
      get("activity-status").textContent = action === "delete" ? "기록을 삭제했습니다." : "기록을 저장했습니다.";
      await load();
    } catch (error) {
      (editor.open ? get("activity-error") : get("activity-status")).textContent = error.message;
    } finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  }
  get("activity-more").onclick = event => {
    const panel = get("activity-manage");
    panel.hidden = !panel.hidden;
    event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
    if (panel.hidden && managing) get("activity-edit-mode").click();
  };
  get("activity-add").onclick = () => edit(null);
  get("activity-edit-mode").onclick = event => {
    managing = !managing;
    event.currentTarget.setAttribute("aria-pressed", String(managing));
    get("activity-status").textContent = managing ? "수정하거나 삭제할 기록을 선택하세요." : "";
    render();
  };
  get("activity-cancel").onclick = () => editor.close();
  get("activity-remove").onclick = () => {
    if (confirm("이 활동을 공개 목록에서 삭제할까요?")) save("delete");
  };
  form.onsubmit = event => {
    event.preventDefault();
    save(edited ? "update" : "create");
  };
  render();
  load().catch(error => {
    photoStatus = "error";
    get("activity-status").textContent = error.message;
    get("photo-status").textContent = "활동 사진을 불러오지 못했습니다.";
  });
})();
