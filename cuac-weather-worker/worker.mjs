import seed from "../cuac-web-mockup/map/weather-data.json" with { type: "json" };
import stationRegistry from "./stations.json" with { type: "json" };

const root = "https://www.weather.go.kr/w/";
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul",
  year: "numeric", month: "2-digit", day: "2-digit" });
const periods = [["am", 0, 6, 12, 9], ["pm", 0, 12, 24, 15], ["tomorrow", 1, 6, 12, 9]];
const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60" };

async function get(path, params) {
  const url = new URL(path, root);
  if (params) url.search = new URLSearchParams(params);
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("KMA " + response.status);
  return response.text();
}

function getPeriods(days, now) {
  const forecast = {};
  for (const [key, offset, start, end, target] of periods) {
    const date = dateFormat.format(new Date(now.getTime() + offset * 86400000));
    const day = days.find(item => item.date === date);
    if (!day) continue;
    const items = (day.items ?? []).map(item => ({ ...item, hour: Number(item.time.slice(0, 2)) }))
      .filter(item => item.hour >= start && item.hour < end && /^-?\d+(?:\.\d+)?$/.test(item.temp));
    const representative = [...items].sort((a, b) => Math.abs(a.hour - target) - Math.abs(b.hour - target))[0];
    if (representative) {
      const wet = items.find(item => Number(item.pty) >= 1 && Number(item.pty) <= 7);
      forecast[key] = { temperature: Number(representative.temp), hour: representative.hour,
        condition: representative.weatherText, precipitation: wet?.weatherText ?? "" };
      continue;
    }
    const suffix = key === "pm" ? "Pm" : "Am";
    const condition = day["weather" + suffix + "Ko"];
    const temp = /^(-?\d+(?:\.\d+)?)\s*℃$/.exec(day[key === "pm" ? "tmxText" : "tmnText"]);
    if (temp && condition) forecast[key] = { temperature: Number(temp[1]), hour: null,
      condition, precipitation: /비|눈|소나기/.test(condition) ? condition : "" };
  }
  return forecast;
}

async function stationForecast(station, now) {
  const { dong, code, region, name, lon, lat } = station;
  const html = await get("wnuri-fct2021/main/digital-forecast.do",
    { code: dong, unit: "m/s", hr1: "N", ts: "", lat, lon });
  const data = /const rawDailyItems\s*=\s*(\[[\s\S]*?\]);/.exec(html);
  if (!data) throw new Error("Missing forecast for " + name);
  const forecast = getPeriods(JSON.parse(data[1]), now);
  if (!forecast.pm || !forecast.tomorrow) throw new Error("Missing afternoon or next-day forecast for " + name);
  return { code, region, name, lon, lat, station: station.station, periods: forecast };
}

async function activeWarnings(now, stations) {
  const html = await get("wnuri-fct2021/weather/warning.do");
  const table = /<table[^>]*id="current-warnings"[\s\S]*?<\/table>/.exec(html);
  if (!table) throw new Error("Missing KMA warning table");
  const warnings = {};
  for (const row of table[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)]
      .map(cell => cell[1].replace(/<[^>]*>/g, "").trim());
    if (!["주의보", "경보"].includes(cells[1]) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(cells[4])) continue;
    if (new Date(cells[4].replace(" ", "T") + ":00+09:00") > now) continue;
    const names = cells[2].split(/[(),]/).map(name => name.trim());
    for (const station of stations) {
      const whole = { "North Jeolla": ["전북", "전북특별자치도", "전라북도"],
        "South Jeolla": ["전남", "전라남도", "전남광주통합특별시"], Gwangju: ["광주", "광주광역시"] };
      if (names.includes(station.name) || names.includes(station.name + "전역") ||
          (station.name.startsWith("전주시") && names.includes("전주시")) || whole[station.region]?.includes(cells[2])) {
        (warnings[station.code] ??= []).push(cells[0] + " " + cells[1]);
      }
    }
  }
  return warnings;
}

export async function refresh(store, now = new Date()) {
  const date = dateFormat.format(now);
  const saved = await store.get("latest", "json");
  const afterDailyRefresh = saved && Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Seoul", hour: "2-digit", hourCycle: "h23"
  }).format(new Date(saved.updatedAt))) >= 6;
  if (saved?.date === date && afterDailyRefresh && !saved.failed.length &&
      saved.warnings !== null && saved.stations.every(station => station.periods.am && !station.periods.am.carried)) return saved;
  const stations = [];
  const failed = [];
  const yesterday = dateFormat.format(new Date(now.getTime() - 86400000));
  const previousPeriods = new Map(saved?.stations.map(station => [station.code, station.periods]));
  for (let index = 0; index < stationRegistry.length; index += 5) {
    const batch = stationRegistry.slice(index, index + 5);
    const results = await Promise.allSettled(batch.map(station => stationForecast(station, now)));
    results.forEach((result, offset) => {
      if (result.status !== "fulfilled") {
        failed.push(batch[offset].name);
        return;
      }
      const station = result.value;
      const previous = previousPeriods.get(station.code);
      if (!station.periods.am && saved?.date === date && previous?.am) {
        station.periods.am = previous.am;
      } else if (!station.periods.am && saved?.date === yesterday && previous?.tomorrow) {
        station.periods.am = { ...previous.tomorrow, carried: true };
      }
      stations.push(station);
    });
  }
  if (stations.length < stationRegistry.length * 0.9) throw new Error("KMA forecast collection incomplete: "+stations.length+"/"+stationRegistry.length);
  const warnings = await activeWarnings(now, stations).catch(() => null);
  if (saved?.date === date && (saved.stations.length > stations.length ||
    (saved.stations.length === stations.length && saved.warnings !== null && warnings === null))) return saved;
  const snapshot = { date, updatedAt: now.toISOString(), stations, failed, warnings };
  await store.put("latest", JSON.stringify(snapshot));
  return snapshot;
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" || new URL(request.url).pathname !== "/weather-data.json") {
      return new Response(null, { status: 404, headers });
    }
    const forecast = await env.FORECASTS.get("latest", "json");
    return Response.json(forecast ?? seed, { headers });
  },
  scheduled(event, env, ctx) {
    ctx.waitUntil(refresh(env.FORECASTS, new Date(event.scheduledTime)));
  }
};
