(() => {
  const get = id => document.getElementById(id);
  const sections = {
    schedule: { empty: "등록된 일정이 없습니다.", columns: ["date", "title", "place"] },
    equipment: { empty: "공개된 장비 현황이 없습니다.", columns: ["title", "spec", "status"] },
    school: { empty: "등록된 교육 과정이 없습니다.", columns: ["school", "class", "date", "title"] }
  };
  const monthFormat = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long" });
  const seoulFormat = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul", year:"numeric", month:"2-digit"});
  const currentMonth = () => new Date(seoulFormat.format(new Date()) + "-01T12:00:00");
  const seoulDay = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul", dateStyle:"short"});
  let selectedDate = "";

  function recruitment(row) {
    const today = seoulDay.format(new Date());
    if (row.enrollEnd && today > row.enrollEnd) return "마감";
    if (row.enrollStart && today < row.enrollStart) return "모집 예정";
    return row.enrollStart && row.enrollEnd ? "모집 중" : "일정 미정";
  }

  function rowValues(section, row, columns) {
    if (section === "equipment") {
      const quantity = row.available == null ? "—" :
        row.total == null ? row.available : row.available + " / " + row.total;
      return [row.title, row.spec, quantity, [row.status, row.returnDate].filter(Boolean).join(" · ")];
    }
    if (section === "school") return [row.school, row.class, row.date, row.title];
    return columns.map(key => row[key]);
  }

  function renderCalendar(rows, monthKey) {
    const days = get("schedule-days");
    const counts = new Map();
    for (const row of rows) counts.set(row.date, (counts.get(row.date) ?? 0) + 1);
    days.replaceChildren();
    for (let i = 0; i < month.getDay(); i++) days.append(document.createElement("span"));
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let day = 1; day <= last; day++) {
      const key = monthKey + "-" + String(day).padStart(2, "0");
      const count = counts.get(key) ?? 0;
      const item = document.createElement("button");
      item.textContent = day;
      item.type = "button";
      item.dataset.date = key;
      item.setAttribute("aria-label", key + ", 일정 " + count + "건");
      item.setAttribute("aria-pressed", String(selectedDate === key));
      item.setAttribute("aria-controls", "schedule-details");
      if (count) {
        const dots = document.createElement("span");
        dots.className = "schedule-dots";
        dots.setAttribute("aria-hidden", "true");
        for (let i = 0; i < count; i++) dots.append(document.createElement("i"));
        item.append(dots);
      }
      item.onclick = () => {
        selectedDate = selectedDate === key ? "" : key;
        render("schedule");
        days.querySelector('[data-date="' + key + '"]').focus();
      };
      days.append(item);
    }
    get("schedule-calendar").hidden = false;
    get("schedule-all").hidden = !selectedDate;
    get("schedule-list-title").textContent = selectedDate ? Number(selectedDate.slice(5, 7)) + "월 " + Number(selectedDate.slice(8)) + "일 일정" : "이달 일정";
  }
  let month = currentMonth();
  let records;
  let pending;
  function render(section) {
    const {empty, columns} = sections[section];
    const search = get(section + "-filter");
    const query = search?.value.trim().toLocaleLowerCase("ko") ?? "";
    const date = month.getFullYear() + "-" + String(month.getMonth() + 1).padStart(2, "0");
    const available = get("equipment-available").checked;
    const category = get("equipment-category").value;
    const schoolState = get("school-recruitment").value;
    let rows = records[section].filter(row =>
      (section !== "schedule" || String(row.date).startsWith(date + "-")) &&
      (section !== "equipment" || !available || row.status === "대여 가능") &&
      (section !== "equipment" || !category || row.category === category) &&
      (section !== "school" || !schoolState || recruitment(row) === schoolState) &&
      columns.some(key => String(row[key] ?? "").toLocaleLowerCase("ko").includes(query))
    );
    if (section === "schedule") {
      renderCalendar(rows, date);
      if (selectedDate) rows = rows.filter(row => row.date === selectedDate);
    }
    if (section !== "equipment") rows.sort((a,b) => String(a.date).localeCompare(String(b.date)));
    const body = get(section + "-rows");
    body.replaceChildren(...rows.map(row => {
      const line = document.createElement("tr");
      for (const [index, value] of rowValues(section, row, columns).entries()) {
        const cell = document.createElement("td");
        cell.textContent = value ?? "—";
        if (section === "school" && index === 3) {
          const details = document.createElement("details");
          const summary = document.createElement("summary");
          summary.textContent = (value || "과정") + " · " + recruitment(row);
          const description = document.createElement("p");
          description.textContent = [row.enrollStart, row.enrollEnd].filter(Boolean).join(" ~ ");
          if (description.textContent) description.textContent = "신청 기간 " + description.textContent;
          else description.textContent = "공개된 신청 기간이 없습니다.";
          details.append(summary, description);
          cell.replaceChildren(details);
        }
        if (section === "schedule" && index === 1 && row.note) {
          const memo = document.createElement("p");
          memo.className = "schedule-memo";
          memo.textContent = row.note;
          cell.append(memo);
        }
        line.append(cell);
      }
      return line;
    }));
    get(section + "-table").hidden = !rows.length;
    get(section + "-status").textContent = rows.length ? "" :
      section === "schedule" && selectedDate ? "이날 일정이 없습니다." :
      query || schoolState && section === "school" || (section === "equipment" && (available || category)) ? "조건에 맞는 기록이 없습니다." : empty;
  }
  function updateMonth() {
    selectedDate = "";
    get("schedule-month").textContent = monthFormat.format(month);
    if (records) render("schedule");
  }
  for (const button of document.querySelectorAll("[data-schedule-step]")) {
    button.onclick = () => { month.setMonth(month.getMonth() + Number(button.dataset.scheduleStep)); updateMonth(); };
  }
  get("schedule-today").onclick = () => { month = currentMonth(); updateMonth(); };
  for (const section of ["equipment", "school"]) {
    get(section + "-filter").oninput = () => { if (records) render(section); };
  }
  get("schedule-all").onclick = () => { updateMonth(); get("schedule-today").focus(); };
  get("school-recruitment").onchange = () => { if (records) render("school"); };
  get("equipment-available").onchange = () => { if (records) render("equipment"); };
  get("equipment-category").onchange = () => { if (records) render("equipment"); };
  updateMonth();

  const endpoint = document.querySelector('meta[name="activity-store"]').content;
  async function request(payload) {
    const url = new URL(endpoint);
    url.searchParams.set("view", "club");
    url.searchParams.set("v", Date.now());
    const options = {signal: AbortSignal.timeout(20000)};
    if (payload) Object.assign(options, {method:"POST", body:JSON.stringify(payload)});
    const response = await fetch(url, options);
    if (!response.ok) throw Error("공유 저장소에 연결하지 못했습니다.");
    const data = await response.json();
    if (data.error) throw Error(data.error);
    return data;
  }

  const editor = get("club-editor");
  const form = get("club-form");
  const pick = get("club-pick");
  const fields = get("club-fields");
  const notice = get("club-editor-status");
  const labels = {schedule:"일정",equipment:"장비대여",school:"등산학교"};
  const inputs = {
    schedule:[["title","일정 이름",100,true],["date","날짜","date",true],["place","장소",130],["note","메모","textarea"]],
    equipment:[["title","장비 이름",100,true],["category","종류",60],["spec","규격",100],
      ["status","대여 상태",["대여 가능","대여 중","점검 중"]],["available","남은 수량","number"],
      ["total","전체 수량","number"],["returnDate","반납 예정일","date"]],
    school:[["school","학교",100,true],["class","반",60,true],["date","교육 날짜","date",true],
      ["title","과정 이름",100,true],["enrollStart","신청 시작일","date"],["enrollEnd","신청 마감일","date"]]
  };
  let editingSection;
  let edited;
  let busy = false;
  let signature = "";
  function fillEditor() {
    edited = records[editingSection].find(row => row.id === pick.value);
    get("club-remove").hidden = !edited;
    notice.textContent = "";
    fields.replaceChildren();
    for (const [name,label,type,required] of inputs[editingSection]) {
      const wrapper = document.createElement("label");
      const input = document.createElement(Array.isArray(type) ? "select" : type === "textarea" ? "textarea" : "input");
      input.name = name;
      if (Array.isArray(type)) for (const option of type) input.add(new Option(option,option));
      else if (typeof type === "number") input.maxLength = type;
      else if (type === "textarea") { input.rows = 4; input.maxLength = 600; }
      else {
        input.type = type;
        if (type === "number") { input.min = "0"; input.max = "9999"; }
      }
      input.required = Boolean(required);
      if (edited) input.value = edited[name] ?? "";
      wrapper.append(label,input);
      fields.append(wrapper);
    }
  }
  pick.onchange = fillEditor;
  get("club-close").onclick = () => editor.close();
  editor.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  for (const button of document.querySelectorAll("[data-manage]")) {
    button.disabled = true;
    button.onclick = () => {
      editingSection = button.dataset.manage;
      get("club-editor-title").textContent = labels[editingSection] + " 기록 관리";
      pick.replaceChildren(new Option("새 기록 추가",""), ...records[editingSection]
        .map(row => new Option([row.title,row.date].filter(Boolean).join(" · "),row.id)));
      fillEditor();
      editor.showModal();
    };
  }

  function applyRecords(data) {
    if (!Object.keys(sections).every(key => Array.isArray(data[key]))) throw Error("공유 기록 형식을 확인하지 못했습니다.");
    const nextSignature = JSON.stringify(data);
    if (nextSignature === signature) return;
    signature = nextSignature;
    records = data;
    const categories = [...new Set(records.equipment.map(row => row.category).filter(Boolean))]
      .sort((a,b) => a.localeCompare(b, "ko"));
    const categorySelect = get("equipment-category");
    const selected = categorySelect.value;
    categorySelect.replaceChildren(new Option("전체",""), ...categories.map(value => new Option(value,value)));
    categorySelect.value = categories.includes(selected) ? selected : "";
    Object.keys(sections).forEach(render);
    for (const button of document.querySelectorAll("[data-manage]")) button.disabled = false;
  }

  function loadOnPage() {
    if (!Object.hasOwn(sections, location.hash.slice(1)) || pending) return pending;
    pending = request().then(applyRecords).then(() => {
      for (const key of Object.keys(sections)) get(key + "-retry").hidden = true;
    }).catch(() => {
      for (const key of Object.keys(sections)) {
        if (!records) get(key + "-status").textContent = "공유 기록을 불러오지 못했습니다.";
        get(key + "-retry").hidden = false;
      }
    }).finally(() => { pending = null; });
    return pending;
  }

  async function save(action) {
    if (busy) return;
    busy = true;
    const controls = [...form.elements];
    const values = Object.fromEntries(new FormData(form));
    for (const control of controls) control.disabled = true;
    notice.textContent = "저장 중입니다.";
    try {
      if (pending) await pending;
      const result = await request({...values,section:editingSection,action,id:edited?.id,version:edited?.version});
      if (!result.ok) throw Error("공유 저장 여부를 확인하지 못했습니다.");
      applyRecords(result.records);
      editor.close();
      if (action !== "delete" && editingSection === "schedule") {
        month = new Date(values.date.slice(0,7) + "-01T12:00:00");
        updateMonth();
      }
    } catch (error) {
      notice.textContent = error.message;
      loadOnPage();
    } finally {
      for (const control of controls) control.disabled = false;
      busy = false;
    }
  }
  form.onsubmit = event => { event.preventDefault(); save(edited ? "update" : "create"); };
  get("club-remove").onclick = () => {
    if (edited && confirm(edited.title + " 기록을 삭제할까요?")) save("delete");
  };
  for (const key of Object.keys(sections)) get(key + "-retry").onclick = loadOnPage;
  window.addEventListener("hashchange", loadOnPage);
  window.addEventListener("focus", () => { if (!editor.open) loadOnPage(); });
  window.setInterval(() => { if (!document.hidden && !editor.open) loadOnPage(); }, 12000);
  loadOnPage();
})();
