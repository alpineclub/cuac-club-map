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
      const count = counts.get(key);
      const item = document.createElement(count ? "button" : "span");
      item.textContent = day;
      if (count) {
        item.type = "button";
        item.dataset.date = key;
        item.setAttribute("aria-label", key + ", 일정 " + count + "건");
        item.setAttribute("aria-pressed", String(selectedDate === key));
        const badge = document.createElement("small");
        badge.textContent = count + "건";
        item.append(badge);
        item.onclick = () => {
          selectedDate = selectedDate === key ? "" : key;
          render("schedule");
          days.querySelector('[data-date="' + key + '"]').focus();
        };
      }
      days.append(item);
    }
    get("schedule-calendar").hidden = false;
    get("schedule-all").hidden = !selectedDate;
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
        line.append(cell);
      }
      return line;
    }));
    get(section + "-table").hidden = !rows.length;
    get(section + "-status").textContent = rows.length ? "" :
      query || selectedDate && section === "schedule" || schoolState && section === "school" || (section === "equipment" && (available || category)) ? "조건에 맞는 기록이 없습니다." : empty;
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

  function loadOnPage() {
    const section = location.hash.slice(1);
    if (!Object.hasOwn(sections, section) || records || pending) return;
    pending = fetch("club-records.json").then(response => {
      if (!response.ok) throw Error("load");
      return response.json();
    }).then(data => {
      if (!Object.keys(sections).every(key => Array.isArray(data[key]))) throw Error("data");
      records = data;
      const categories = [...new Set(records.equipment.map(row => row.category).filter(Boolean))]
        .sort((a,b) => a.localeCompare(b, "ko"));
      for (const category of categories) get("equipment-category").add(new Option(category, category));
      Object.keys(sections).forEach(render);
    }).catch(() => {
      for (const key of Object.keys(sections)) {
        get(key + "-status").textContent = "기록을 불러오지 못했습니다. 다시 시도해 주세요.";
        get(key + "-retry").hidden = false;
      }
    }).finally(() => { pending = null; });
  }
  for (const key of Object.keys(sections)) get(key + "-retry").onclick = () => {
    for (const name of Object.keys(sections)) {
      get(name + "-retry").hidden = true;
      get(name + "-status").textContent = "기록을 불러오는 중입니다.";
    }
    loadOnPage();
  };
  window.addEventListener("hashchange", loadOnPage);
  loadOnPage();
})();
