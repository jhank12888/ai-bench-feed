// Daily check of the skill repos the dashboard lists. Writes skills.json: dates, release tags and skill folder names.
// The list is read from the dashboard's public skills-data.js (argument 1 may be a local file instead). No verdicts.
// A push to this file, or the "Run workflow" button, runs the check at once.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { buildFeed } from './skills-lib.mjs';

const src = process.argv[2] || 'https://home-dashboard.jhank12888.workers.dev/skills-data.js';
const text = /^https:/.test(src) ? await fetch(src).then((r) => { if (!r.ok) throw new Error('list ' + r.status); return r.text(); }) : readFileSync(src, 'utf8');
const w = {};
vm.runInNewContext(text, { window: w });
const urls = w.AIQ_SKILLS.list.map((r) => r[1]);

const token = process.env.GITHUB_TOKEN;
async function gh(path) {
  const r = await fetch('https://api.github.com' + path, { headers: { 'User-Agent': 'skills-feed', Accept: 'application/vnd.github+json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

const prev = existsSync('skills.json') ? JSON.parse(readFileSync('skills.json', 'utf8')) : null;
const out = await buildFeed(urls, gh, prev);
const n = Object.keys(out.repos).length;
if (!n || out.failed.length >= n) { console.error('nothing could be checked; skills.json left as it was'); process.exit(1); }
writeFileSync('skills.json', JSON.stringify(out, null, 1) + '\n');
for (const [repo, v] of Object.entries(out.repos)) {
  const days = Object.entries(out.rows).filter(([u]) => u.startsWith('https://github.com/' + repo)).map(([, r]) => r.day);
  const f = v.folders || {};
  console.log(`${repo}: commit ${days.join(' / ')}, release ${v.release ? v.release.tag : 'none'}, ${Object.keys(f).length} skill folders, ${Object.values(f).filter((x) => x[0]).length} added since first run`);
}
console.log(`checked ${n} repos, ${out.failed.length} failed`);
