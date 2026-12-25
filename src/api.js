import { createGithubService } from "./githubService.js";
import { localStore } from "./services/localStore.js";
import { invoke, isTauri } from "@tauri-apps/api/core";

const config = typeof window !== "undefined" ? window.__ANALOG_CONFIG__ : null;
const isLocal = !!(config && config.token);
const isDesktop = isTauri();
const localService = isLocal ? createGithubService(config) : null;

async function remoteGetRolls() {
  if (isLocal) return localService.getRolls();
  const res = await fetch("/api/rolls");
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return data.rolls;
}

async function remoteSaveRoll(payload) {
  if (isLocal) return localService.saveRoll(payload);
  const res = await fetch("/api/rolls", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return data.sha;
}

async function remoteDeleteRoll(id, sha) {
  if (isLocal) return localService.deleteRoll(id, sha);
  const res = await fetch(`/api/rolls?id=${id}&sha=${sha}`, { method: "DELETE" });
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
}

async function remoteGetCameras() {
  if (isLocal) return localService.getCameras();
  const res = await fetch("/api/cameras");
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return data;
}

async function remoteSaveCameras(camerasList, sha) {
  if (isLocal) return localService.saveCameras(camerasList, sha);
  const res = await fetch("/api/cameras", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cameras: camerasList, sha })
  });
  const data = await res.json();
  if (!data.success) throw new Error(data.error);
  return data.sha;
}

async function syncPending() {
  const queue = await localStore.getQueue();
  let failedAt = queue.length;

  for (let index = 0; index < queue.length; index += 1) {
    const operation = queue[index];
    try {
      if (operation.type === "save-roll") {
        const sha = await remoteSaveRoll(operation.payload);
        const rolls = await localStore.getRolls();
        await localStore.setRolls(rolls.map((roll) =>
          roll.id === operation.payload.id ? { ...roll, _sha: sha } : roll
        ));
      } else if (operation.type === "delete-roll") {
        await remoteDeleteRoll(operation.rollId, operation.sha);
      } else if (operation.type === "save-cameras") {
        const sha = await remoteSaveCameras(operation.list, operation.sha);
        const cameras = await localStore.getCameras();
        await localStore.setCameras({ ...cameras, sha });
      }
    } catch (error) {
      failedAt = index;
      console.warn("同步操作暂时失败:", error.message);
      break;
    }
  }

  await localStore.setQueue(queue.slice(failedAt));
}

export const api = {
  isLocal,
  modeName: isLocal ? "本地模式 (直连 GitHub)" : "云端模式 (Pages 代理)",

  async getRolls() {
    if (isDesktop) return invoke("list_rolls");
    if (await localStore.hasRolls()) return localStore.getRolls();
    try {
      const rolls = await remoteGetRolls();
      await localStore.setRolls(rolls);
      return rolls;
    } catch (error) {
      console.warn("远端胶卷数据暂不可用，先以本地空数据启动:", error.message);
      return [];
    }
  },

  async saveRoll(payload) {
    if (isDesktop) {
      await invoke("save_roll", { roll: payload });
      return null;
    }
    const rolls = await localStore.getRolls();
    const nextRolls = rolls.some((roll) => roll.id === payload.id)
      ? rolls.map((roll) => roll.id === payload.id ? payload : roll)
      : [payload, ...rolls];
    await localStore.setRolls(nextRolls);

    try {
      const sha = await remoteSaveRoll(payload);
      await localStore.setRolls(nextRolls.map((roll) =>
        roll.id === payload.id ? { ...roll, _sha: sha } : roll
      ));
      return sha;
    } catch {
      await localStore.enqueue({ type: "save-roll", payload });
      return payload._sha || null;
    }
  },

  async deleteRoll(id, sha) {
    if (isDesktop) return invoke("delete_roll", { id });
    await localStore.setRolls((await localStore.getRolls()).filter((roll) => roll.id !== id));
    try {
      await remoteDeleteRoll(id, sha);
    } catch {
      await localStore.enqueue({ type: "delete-roll", rollId: id, sha });
    }
  },

  async getCameras() {
    if (isDesktop) return { list: await invoke("get_cameras"), sha: null };
    if (await localStore.hasCameras()) return localStore.getCameras();
    try {
      const cameras = await remoteGetCameras();
      await localStore.setCameras(cameras);
      return cameras;
    } catch (error) {
      console.warn("远端相机数据暂不可用，先以本地空数据启动:", error.message);
      return { list: [], sha: null };
    }
  },

  async saveCameras(camerasList, sha) {
    if (isDesktop) {
      await invoke("save_cameras", { cameras: camerasList });
      return null;
    }
    const current = await localStore.getCameras();
    await localStore.setCameras({ list: camerasList, sha });
    try {
      const nextSha = await remoteSaveCameras(camerasList, sha);
      await localStore.setCameras({ list: camerasList, sha: nextSha });
      return nextSha;
    } catch {
      await localStore.enqueue({ type: "save-cameras", list: camerasList, sha: current.sha });
      return sha;
    }
  },

  async refresh() {
    await syncPending();
    const [rolls, cameras] = await Promise.all([remoteGetRolls(), remoteGetCameras()]);
    await localStore.setRolls(rolls);
    await localStore.setCameras(cameras);
    return { rolls, cameras };
  }
};

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    syncPending().catch((error) => console.warn("离线变更仍未同步:", error));
  });
}
