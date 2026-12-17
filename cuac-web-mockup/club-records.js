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
    const rows = records[section].filter(row =>
      (section !== "schedule" || String(row.date).startsWith(date + "-")) &&
      (section !== "equipment" || !available || row.status === "대여 가능") &&
      (section !== "equipment" || !category || row.category === category) &&
      columns.some(key => String(row[key] ?? "").toLocaleLowerCase("ko").includes(query))
    );
    if (section !== "equipment") rows.sort((a,b) => String(a.date).localeCompare(String(b.date)));
    const body = get(section + "-rows");
    body.replaceChildren(...rows.map(row => {
      const line = document.createElement("tr");
      for (const key of columns) {
        const cell = document.createElement("td");
        cell.textContent = row[key] || "—";
        line.append(cell);
      }
      return line;
    }));
    get(section + "-table").hidden = !rows.length;
    get(section + "-status").textContent = rows.length ? "" :
      query || (section === "equipment" && (available || category)) ? "조건에 맞는 기록이 없습니다." : empty;
  }
  function updateMonth() {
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
