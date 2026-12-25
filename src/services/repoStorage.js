// src/services/repoStorage.js

/**
 * 确保/创建 rolls 子目录句柄
 */
async function getRollsDir(repoHandle, create = true) {
  return await repoHandle.getDirectoryHandle('rolls', { create });
}

/**
 * 读取本地 repo/ 完整数据
 */
export async function loadRepoData(repoHandle) {
  if (!repoHandle) return { rolls: [], cameras: [] };

  // 1. 读取 cameras.json
  let cameras = [];
  try {
    const camFileHandle = await repoHandle.getFileHandle('cameras.json');
    const file = await camFileHandle.getFile();
    const text = await file.text();
    cameras = JSON.parse(text || '[]');
  } catch (err) {
    console.warn("未找到 cameras.json 或为空，初始化为空数组");
  }

  // 2. 遍历 rolls/ 目录下的所有 roll_*.json
  const rolls = [];
  try {
    const rollsDir = await getRollsDir(repoHandle, false);
    for await (const entry of rollsDir.values()) {
      if (entry.kind === 'file' && entry.name.endsWith('.json')) {
        const file = await entry.getFile();
        const text = await file.text();
        try {
          rolls.push(JSON.parse(text));
        } catch (e) {
          console.error(`解析文件失败: ${entry.name}`, e);
        }
      }
    }
  } catch (err) {
    console.warn("未找到 rolls/ 目录，将在初次保存时自动创建");
  }

  // 胶卷按 ID 自然排序（降序排列，新卷在前）
  rolls.sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));

  return { rolls, cameras };
}

/**
 * 写入单个胶卷：repo/rolls/roll_XXXX.json
 */
export async function saveRollFile(repoHandle, roll) {
  const rollsDir = await getRollsDir(repoHandle, true);
  const fileName = `${roll.id}.json`;
  
  const fileHandle = await rollsDir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();

  // 纯净数据落盘
  const cleanData = { ...roll };
  delete cleanData._sha;

  await writable.write(JSON.stringify(cleanData, null, 2));
  await writable.close();
}

/**
 * 删除胶卷文件
 */
export async function deleteRollFile(repoHandle, rollId) {
  const rollsDir = await getRollsDir(repoHandle, false);
  await rollsDir.removeEntry(`${rollId}.json`);
}

/**
 * 写入相机字典：repo/cameras.json
 */
export async function saveCamerasFile(repoHandle, cameras) {
  const fileHandle = await repoHandle.getFileHandle('cameras.json', { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(cameras, null, 2));
  await writable.close();
}