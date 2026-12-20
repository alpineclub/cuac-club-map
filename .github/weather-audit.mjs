import { appendFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const repo = process.env.GITHUB_REPOSITORY;
const workflow = "/repos/" + repo + "/actions/workflows/publish.yml";
const [owner, repository] = repo.split("/");
const base = `https://${owner}.github.io/${repository}/`;
const timezone = "Asia/Seoul";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format();
const local = value => value ? new Date(value).toLocaleString("ko-KR", { timeZone: timezone, hour12: false }) : "—";
const morning = new Date(today + "T05:45:00+09:00");
const summary = [];

async function api(path, options = {}) {
  const response = await fetch("https://api.github.com" + path, {
    ...options,
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + process.env.GH_TOKEN },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("GitHub API: " + response.status);
  if (response.status !== 204) return response.json();
}

async function publicReading() {
  const url = new URL("map/weather-data.json", base);
  url.searchParams.set("audit", Date.now());
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("Public map data HTTP " + response.status);
  const data = await response.json();
  const ready = data.date === today && new Date(data.updatedAt) >= morning &&
    data.stations?.length === 42 && data.failed?.length === 0;
  return { data, ready, at: new Date() };
}

const safeReading = () => publicReading().catch(error => ({ ready: false, error: error.message }));
let reading = await safeReading();
const since = encodeURIComponent(">=" + morning.toISOString());
const getRuns = async () => (await api(workflow + "/runs?per_page=25&created=" + since)).workflow_runs;
const mainTitle = "Weather schedule 0 21 * * * UTC";
const scheduledAudit = process.env.GITHUB_EVENT_NAME === "schedule";
let recoveryRequestedAt;
try {
  if (!reading.ready) {
    recoveryRequestedAt = new Date();
    await api(workflow + "/dispatches", {
      method: "POST", body: JSON.stringify({ ref: "main" })
    });
    summary.push("공개 예보가 없거나 일부 지점이 누락되어 클라우드 복구 실행을 요청했습니다.", "");
    for (let attempt = 0; attempt < 18 && !reading.ready; attempt++) {
      await wait(20000);
      reading = await safeReading();
    }
  }
  let runs = await getRuns();
  for (let attempt = 0; scheduledAudit && attempt < 4 &&
      !runs.some(run => run.display_title === mainTitle && run.status === "completed"); attempt++) {
    await wait(20000);
    runs = await getRuns();
  }
  reading = await safeReading();
  summary.push(
    "| 예약(한국시간) | 실제 시작 | 게시 완료 | 상태 |",
    "|---|---|---|---|"
  );
  for (const [time, cron] of [["05:45", "45 20"], ["06:00", "0 21"], ["06:15", "15 21"]]) {
    const run = runs.find(item => item.event === "workflow_dispatch" && item.display_title === "Cloud weather " + time.replace(":", "") + " KST") ??
      runs.find(item => item.event === "schedule" && item.display_title === "Weather schedule " + cron + " * * * UTC");
    const deploy = run && (await api("/repos/" + repo + "/actions/runs/" + run.id + "/jobs")).jobs
      .find(job => job.name === "deploy");
    const published = deploy?.steps?.find(step => step.name === "Deploy the club site" && step.conclusion === "success");
    const planned = new Date(today + "T" + time + ":00+09:00");
    const lag = run && Math.max(0, Math.round((new Date(run.run_started_at) - planned) / 60000));
    summary.push(run
      ? "| " + time + " | " + local(run.run_started_at) + " (" + lag + "분 차이) | " + local(published?.completed_at) + " | [" +
        (run.conclusion ?? run.status) + "](" + run.html_url + ") |"
      : "| " + time + " | — | — | 아직 실행 기록 없음 |");
    if (run?.conclusion === "failure") {
      const { jobs } = await api("/repos/" + repo + "/actions/runs/" + run.id + "/jobs");
      const failures = jobs.flatMap(job => job.steps ?? []).filter(step => step.conclusion === "failure");
      if (failures.length) summary.push("| " + time + " 실패 단계 | — | — | " + failures.map(step => step.name).join(", ") + " |");
    }
  }
  if (recoveryRequestedAt) {
    const recovered = runs.find(run => run.event === "workflow_dispatch" &&
      new Date(run.created_at) >= new Date(recoveryRequestedAt.getTime() - 1000));
    summary.push("", "복구 요청 시각: " + local(recoveryRequestedAt));
    if (recovered) summary.push("복구 실행: " + (recovered.conclusion ?? recovered.status) + " · " + recovered.html_url);
    summary.push(reading.ready ? "공개 지도에서 최신 예보를 확인했습니다." : "공개 지도에 복구 결과가 아직 반영되지 않았습니다.");
  }
  summary.push("", "공개 데이터 수집 시각: " + local(reading.data?.updatedAt),
    "", "공개 주소에서 확인한 시각: " + local(reading.at),
    "", reading.ready ? "오늘 예보 42개 지점 확인." : (reading.error ?? "오늘 예보 42개 지점을 확인하지 못했습니다."));
} catch (error) {
  summary.push("", "점검 오류: " + error.message);
  throw error;
} finally {
  const report = summary.join("\n") + "\n\n공개 지도: " + base + "map/\n";
  await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  if (process.env.WEATHER_REPORT) await appendFile(process.env.WEATHER_REPORT, report);
}
if (!reading.ready) throw new Error("Public forecast was not refreshed after the recovery attempt");
