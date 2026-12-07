// Boils Epoch AI's benchmark data (CC BY 4.0, https://epoch.ai/benchmarks) down to the top 3 models per benchmark.
// Run by GitHub Actions once a day after unzipping benchmark_data.zip into ./data. Writes bench.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] || ''])));
}

// file, display name, score column, unit ('pct' = share of tasks, 'min' = minutes), name column if nicer than the version id
const BENCHES = [
  ['swe_bench_verified.csv', 'SWE-bench Verified', 'mean_score', 'pct'],
  ['gpqa_diamond.csv', 'GPQA Diamond', 'mean_score', 'pct'],
  ['frontiermath.csv', 'FrontierMath', 'mean_score', 'pct'],
  ['terminalbench_external.csv', 'Terminal-Bench', 'Accuracy mean', 'pct', 'Name'],
  ['osworld_2_external.csv', 'OSWorld', 'Binary accuracy', 'pct', 'Name'],
  ['metr_time_horizons_external.csv', 'METR time horizon', 'Time horizon', 'min'],
];

const out = { at: new Date().toISOString(), source: 'Epoch AI, Capabilities & benchmarking (epoch.ai/benchmarks), CC BY 4.0', benches: [] };
for (const [file, name, col, unit, nameCol] of BENCHES) {
  const path = 'data/' + file;
  if (!existsSync(path)) continue;
  const best = {};
  for (const r of parseCSV(readFileSync(path, 'utf8'))) {
    const score = parseFloat(r[col]);
    if (!isFinite(score)) continue;
    // one entry per model: effort/settings variants (_max, _high, "(xhigh)") count as the same model, best score kept
    const model = ((nameCol && r[nameCol]) || r['Model version'] || '').replace(/_[a-z0-9-]+$/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!model) continue;
    if (!best[model] || score > best[model].score) best[model] = { model, org: r.Organization || '', score, released: r['Release date'] || '' };
  }
  const top = Object.values(best).sort((a, b) => b.score - a.score).slice(0, 3)
    .map((x) => ({ ...x, score: unit === 'pct' ? Math.round(x.score * 1000) / 10 : Math.round(x.score) }));
  if (top.length) out.benches.push({ name, unit, top });
}
writeFileSync('bench.json', JSON.stringify(out, null, 1));
console.log('wrote', out.benches.length, 'benchmarks');
