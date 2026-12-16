import { readFile, rename, writeFile } from "node:fs/promises";
import { refresh } from "./worker.mjs";

const output = new URL("../cuac-web-mockup/map/weather-data.json", import.meta.url);
const temporary = new URL(output.href + ".tmp");
const store = {
  async get() {
    return JSON.parse(await readFile(output, "utf8"));
  },
  async put(key, value) {
    if (key !== "latest") throw new Error("Unexpected forecast key");
    await writeFile(temporary, value + "\n", "utf8");
    await rename(temporary, output);
  }
};

const snapshot = await refresh(store);
console.log(`${snapshot.updatedAt}: ${snapshot.stations.length} stations, ${snapshot.failed.length} missing`);
