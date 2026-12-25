// src/services/githubSync.js
import { backupConfig } from './backupService.js';

/**
 * 单卷同步提交到 GitHub: rolls/roll_XXXX.json
 */
export async function pushSingleRollToGitHub(roll, commitMsg) {
  const { token, owner, repo, branch = 'main' } = backupConfig.get();
  if (!token) return;

  const path = `rolls/${roll.id}.json`;
  const cleanRoll = { ...roll };
  delete cleanRoll._sha;

  // 1. 查询远端该文件当前的 sha（如果是新增则为 null）
  let remoteSha = null;
  const checkRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=${branch}`, {
    headers: { 'Authorization': `Bearer ${token.trim()}`, 'Accept': 'application/vnd.github.v3+json' }
  });
  if (checkRes.ok) {
    const data = await checkRes.json();
    remoteSha = data.sha;
  }

  // 2. 执行精准 commit
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(cleanRoll, null, 2))));
  await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${token.trim()}`,
      'Content-Type': 'application/json',
      'Accept': 'application/vnd.github.v3+json'
    },
    body: JSON.stringify({
      message: commitMsg || `Archive roll ${roll.id}`,
      content,
      branch,
      ...(remoteSha ? { sha: remoteSha } : {})
    })
  });
}