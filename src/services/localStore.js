import { createStore, del, get, keys, set } from "idb-keyval";

const store = createStore("analog-dashboard", "local-first");

const KEY = {
  rolls: "rolls",
  cameras: "cameras",
  rollsReady: "rolls-ready",
  camerasReady: "cameras-ready",
  queue: "sync-queue"
};

async function read(key, fallback) {
  const value = await get(key, store);
  return value === undefined ? fallback : value;
}

export const localStore = {
  getRolls: () => read(KEY.rolls, []),
  getCameras: () => read(KEY.cameras, { list: [], sha: null }),
  getQueue: () => read(KEY.queue, []),
  async exportData() {
    return {
      format: "analog-dashboard-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      rolls: await read(KEY.rolls, []),
      cameras: (await read(KEY.cameras, { list: [], sha: null })).list || []
    };
  },

  async importData(data) {
    const rolls = Array.isArray(data) ? data : data?.rolls;
    const cameras = Array.isArray(data?.cameras) ? data.cameras : [];
    if (!Array.isArray(rolls)) throw new Error("JSON 必须包含 rolls 数组");
    for (const roll of rolls) {
      if (!roll || typeof roll !== "object" || !/^roll_\d{4}$/.test(roll.id || "") ||
          !roll.film || typeof roll.film.brand !== "string" || typeof roll.film.model !== "string" ||
          !roll.date || !roll.development || !Array.isArray(roll.digitization)) {
        throw new Error(`档案 ${roll?.id || "(无编号)"} 不符合胶卷档案 JSON 结构`);
      }
    }
    await this.setRolls(rolls);
    await this.setCameras({ list: cameras, sha: null });
    await this.setQueue([]);
    return { rolls, cameras };
  },
  hasRolls: async () => Boolean(await get(KEY.rollsReady, store)),
  hasCameras: async () => Boolean(await get(KEY.camerasReady, store)),

  async setRolls(rolls) {
    await set(KEY.rolls, rolls, store);
    await set(KEY.rollsReady, true, store);
  },

  async setCameras(cameras) {
    await set(KEY.cameras, cameras, store);
    await set(KEY.camerasReady, true, store);
  },

  async enqueue(operation) {
    const queue = await read(KEY.queue, []);
    const nextOperation = {
      ...operation,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      createdAt: new Date().toISOString()
    };

    // 同一条记录离线连续编辑时只保留最后一次写入，避免恢复联网后
    // 按过期顺序反复提交同一条数据。
    const sameOperation = (item) =>
      (operation.type === "save-roll" && item.type === "save-roll" && item.payload?.id === operation.payload?.id) ||
      (operation.type === "save-cameras" && item.type === "save-cameras");
    const previousIndex = queue.findIndex(sameOperation);
    if (previousIndex >= 0) queue[previousIndex] = nextOperation;
    else queue.push(nextOperation);
    await set(KEY.queue, queue, store);
  },

  setQueue: (queue) => set(KEY.queue, queue, store),

  async clear() {
    for (const key of await keys(store)) await del(key, store);
  }
};
