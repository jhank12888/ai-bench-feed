// Pure logic for the daily skill check (skills.mjs runs it; the dashboard's tests import it). No network on import.
export const etDay = (iso) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso)) : '');

// github.com/owner/repo[/blob|tree/branch/path]; a file link means its folder. Anything else (a docs page) is null.
export function parseRepo(url) {
  const m = /^https:\/\/github\.com\/([^/?#]+)\/([^/?#]+)(?:\/(?:blob|tree)\/[^/]+\/([^?#]+))?\/?$/.exec(url || '');
  if (!m) return null;
  let path = m[3] || '';
  if (/\.[a-z0-9]+$/i.test(path)) path = path.split('/').slice(0, -1).join('/');
  return { repo: m[1] + '/' + m[2], path };
}

// Skill folders = folders holding a SKILL.md, by folder name (a moved folder is not a new one). Shortest path wins.
export function skillFolders(tree) {
  const out = {};
  const dirs = tree.filter((e) => e.type === 'blob' && /\/SKILL\.md$/.test(e.path)).map((e) => e.path.slice(0, -9));
  dirs.sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  for (const d of dirs) { const n = d.split('/').pop(); if (!out[n]) out[n] = d; }
  return out;
}

// { name: [first-seen day, path] }. '' = there when we first looked (the baseline), never "new".
export function mergeFolders(prev, now, today) {
  const out = {};
  for (const n of Object.keys(prev || {})) if (now[n] || !prev[n][0]) out[n] = [prev[n][0], now[n] || prev[n][1]];
  for (const n of Object.keys(now)) if (!out[n]) out[n] = [prev ? today : '', now[n]];
  return out;
}

// gh(apiPath) returns the parsed answer, null for 404, and throws otherwise. A failed repo keeps yesterday's facts.
export async function buildFeed(urls, gh, prev, now = new Date()) {
  const today = etDay(now.toISOString()), rows = {}, repos = {}, failed = [];
  const paths = {};
  for (const u of urls) { const p = parseRepo(u); if (p) (paths[p.repo] = paths[p.repo] || []).push({ url: u, path: p.path }); }
  for (const repo of Object.keys(paths)) {
    const old = prev && prev.repos && prev.repos[repo];
    try {
      const got = {};
      for (const r of paths[repo]) {
        const c = await gh(`/repos/${repo}/commits?per_page=1${r.path ? '&path=' + encodeURIComponent(r.path) : ''}`);
        if (!c || !c.length) throw new Error('no commit for ' + r.url); // a moved path must not read as "unchanged"
        got[r.url] = { day: etDay(c[0].commit.committer.date), path: r.path };
      }
      const rel = await gh(`/repos/${repo}/releases/latest`);
      const tree = await gh(`/repos/${repo}/git/trees/HEAD?recursive=1`);
      if (!tree) throw new Error('no tree');
      // a cut-off tree is not the folder list: keep what we had rather than call the missing half "new" later
      const folders = tree.truncated ? (old && old.folders) || null : mergeFolders(old && old.folders, skillFolders(tree.tree), today);
      Object.assign(rows, got);
      repos[repo] = { release: rel ? { tag: rel.tag_name, day: etDay(rel.published_at) } : null, folders };
    } catch (e) {
      failed.push(repo);
      console.error(repo + ': ' + e.message);
      if (old) { repos[repo] = old; for (const r of paths[repo]) if (prev.rows[r.url]) rows[r.url] = prev.rows[r.url]; }
    }
  }
  return { at: now.toISOString(), rows, repos, failed };
}
