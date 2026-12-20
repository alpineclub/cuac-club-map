(() => {
  const get = id => document.getElementById(id);
  const detail = get("detail");
  const editor = get("activity-editor");
  const form = get("activity-form");
  const filters = ["전체", "산행", "클라이밍", "암벽등반", "행사·대회", "기타"];
  const endpoint = document.querySelector('meta[name="activity-store"]')?.content;
  const fields = ["title", "date", "type", "place", "photo", "note"];
  let gallery = [], galleryReady = false, galleryPending;
  const galleryEditor = get("gallery-editor");
  const galleryForm = get("gallery-form");
  const galleryPick = get("gallery-pick");
  const galleryMessage = get("gallery-message");
  const imageCache = new Map();
  const photoSource = row => /^cuac-photo:[a-f0-9-]{36}$/.test(row.photo) || /^https:\/\//.test(row.photo) || /^data:image\/jpeg;base64,/.test(row.photo);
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
    if (photoSource(row)) {
      const img = node("img");
      if(row.photo.startsWith('cuac-photo:')) {
        const key=row.id+':'+row.version;
        if(!imageCache.has(key)) imageCache.set(key,window.clubRequest(endpoint,null,'gallery-photo',row.id).then(data=>'data:image/jpeg;base64,'+data.image).catch(error=>{imageCache.delete(key);throw error;}));
        imageCache.get(key).then(src=>{img.src=src;}).catch(()=>{img.dispatchEvent(new Event('error'));});
      } else img.src = row.photo;
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => { img.remove(); image.append(node("span", "photo-error", "사진을 열 수 없습니다. 링크를 확인하세요.")); }, {once:true});
      image.append(img);
    }
    return image;
  }
  function showDetail(row, gallery = null, index = 0) {
    const title = node("h2", "", row.title);
    title.id = "detail-title";
    const copy = node("div", "detail-copy");
    copy.append(title, node("p", "", [row.date,row.type,row.place].filter(Boolean).join(" · ")));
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
    get("activity-filters").hidden = !source.length;
    if (!source.length) get("activity-list").replaceChildren();
    for (const chip of get("activity-filters").children) chip.setAttribute("aria-pressed", String(chip.textContent === filter));
    renderPhotos(source);
  }
  function renderPhotos(source = rows) {
    const type = get("photo-filter").value;
    const year = get("photo-year").value;
    const photos = [...source, ...gallery].filter(row => photoSource(row) &&
        (type === "전체" || row.type === type) && (!year || row.date.startsWith(year + "-")))
      .toSorted((a,b) => b.date.localeCompare(a.date));
    if (photoStatus === "ready" && galleryReady) get("photo-status").textContent = photos.length ? "" :
      type === "전체" && !year ? "등록된 사진이 없습니다." : "조건에 맞는 사진이 없습니다.";
    if (photos.length) get("photo-status").textContent = "";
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
  async function request(body, view) {
    if (!endpoint) throw Error("공유 저장소 연결이 필요합니다.");
    return window.clubRequest(endpoint, body, view);
  }
  async function load() {
    rows = (await request()).rows;
    photoStatus = "ready";
    refreshPhotoYears();
    render();
  }
  function refreshPhotoYears() {
    const yearSelect = get("photo-year");
    const selected = yearSelect.value;
    const years = [...new Set([...rows,...gallery].filter(photoSource)
      .map(row => row.date.slice(0, 4)))].sort().reverse();
    yearSelect.replaceChildren(new Option("전체", ""), ...years.map(year => new Option(year + "년", year)));
    yearSelect.value = years.includes(selected) ? selected : "";
  }
  async function compressPhoto(file) {
    if (file.size > 20 * 1024 * 1024) throw Error("20MB 이하의 사진을 선택해 주세요.");
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      for (const side of [1600,1280,960,720]) {
        const ratio = Math.min(1,side / Math.max(bitmap.width,bitmap.height));
        canvas.width = Math.max(1,Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1,Math.round(bitmap.height * ratio));
        context.fillStyle = "#fff";
        context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(bitmap,0,0,canvas.width,canvas.height);
        for (const quality of [.78,.6,.42]) {
          const image = canvas.toDataURL("image/jpeg",quality).split(",")[1];
          if (image && image.length <= 1000000) return image;
        }
      }
      throw Error("사진을 올릴 크기로 줄이지 못했습니다.");
    } finally { bitmap.close(); }
  }
  function showGalleryForm() {
    const row = gallery.find(entry => entry.id === galleryPick.value);
    for (const field of ["title","date","type"]) galleryForm.elements[field].value =
      row?.[field] ?? (field === "type" ? filters[1] : field === "date" ?
        new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",dateStyle:"short"}).format(new Date()) : "");
    galleryForm.elements.image.value = "";

    get("gallery-delete").hidden = !row;
    galleryMessage.textContent = "";
  }
  async function refreshGallery() {
    const result = await request(null,"gallery");
    if (!Array.isArray(result.rows)) throw Error("공유 사진을 불러오지 못했습니다.");
    const firstLoad = !galleryReady;
    galleryReady = true;
    const key = items => items.map(({id,version}) => id + ":" + version).join("|");
    if (key(result.rows) === key(gallery)) {
      if (firstLoad) renderPhotos();
      return;
    }
    gallery = result.rows;
    refreshPhotoYears();
    renderPhotos();
  }
  function pollGallery() {
    if (location.hash !== "#photos" || galleryEditor.open || document.hidden || galleryPending) return galleryPending;
    galleryPending = refreshGallery().catch(() => {
      if (!galleryReady) get("photo-status").textContent = "공유 사진을 불러오지 못했습니다.";
    }).finally(() => { galleryPending = null; });
    return galleryPending;
  }
  for (const type of filters.slice(1)) get("gallery-type").add(new Option(type,type));
  get("gallery-manage").onclick = async () => {
    try {
      if (galleryPending) await galleryPending;
      await refreshGallery();
      galleryPick.replaceChildren(new Option("새 사진 추가",""), ...gallery.map(row => new Option(row.title + " · " + row.date,row.id)));
      showGalleryForm();
      galleryEditor.showModal();
    } catch(error) { get("photo-status").textContent = error.message; }
  };
  galleryPick.addEventListener("change", showGalleryForm);
  get("gallery-close").onclick = () => galleryEditor.close();
  let galleryBusy = false;
  galleryEditor.addEventListener("cancel",event => { if (galleryBusy) event.preventDefault(); });
  async function saveGallery(action) {
    if (galleryBusy) return;
    galleryBusy = true;
    const {title,date,type,image} = Object.fromEntries(new FormData(galleryForm));
    const row = gallery.find(entry => entry.id === galleryPick.value);
    if (action === "create" && !image?.size) {
      galleryMessage.textContent = "올릴 사진을 선택해 주세요.";
      galleryBusy = false;
      return;
    }
    const controls = [...galleryForm.elements];
    for (const control of controls) control.disabled = true;
    galleryMessage.textContent = "처리 중입니다.";
    try {
      const encoded = action !== "delete" && image?.size ? await compressPhoto(image) : "";
      await request({section:"gallery",action,title,date,type,image:encoded,id:row?.id,version:row?.version});
      galleryEditor.close();
      await refreshGallery();
      if(action === "delete") window.clubUndo(async()=>{await request({section:"gallery",action:"restore",id:row.id,version:row.version+1});await refreshGallery();});
    } catch(error) {
      (galleryEditor.open ? galleryMessage : get("photo-status")).textContent = error.message || "사진을 처리하지 못했습니다.";
    } finally {
      for (const control of controls) control.disabled = false;
      galleryBusy = false;
    }
  }
  galleryForm.onsubmit = event => { event.preventDefault(); saveGallery(galleryPick.value ? "update" : "create"); };
  get("gallery-delete").onclick = () => { if (confirm("이 사진을 공유 목록에서 삭제할까요?")) saveGallery("delete"); };
  addEventListener("hashchange",pollGallery);
  document.addEventListener("visibilitychange",pollGallery);
  setInterval(pollGallery,12000);
  pollGallery();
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
      if(action === "delete") {const removed=edited;window.clubUndo(async()=>{await request({action:"restore",id:removed.id,version:removed.version+1});await load();});}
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
  let refreshPending = false;
  async function refreshActivities() {
    if (refreshPending || busy || editor.open || detail.open || document.hidden || location.hash !== "#activities") return;
    refreshPending = true;
    try { await load(); }
    catch (error) { get("activity-status").textContent = error.message; }
    finally { refreshPending = false; }
  }
  addEventListener("hashchange", refreshActivities);
  addEventListener("focus", refreshActivities);
  setInterval(refreshActivities, 12000);
  render();
  load().catch(error => {
    photoStatus = "error";
    get("activity-status").textContent = error.message;
    get("photo-status").textContent = "활동 사진을 불러오지 못했습니다.";
  });
})();
