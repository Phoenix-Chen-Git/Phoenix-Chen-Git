// Generates self-hosted dark & light GitHub overview SVG cards from the live GitHub API
// (zero reliance on flaky third-party stats servers).
import fs from 'node:fs';
import path from 'node:path';

const USER = process.env.GH_USER || 'Phoenix-Chen-Git';
const TOKEN = process.env.GITHUB_TOKEN || '';
const headers = {
  'user-agent': 'Phoenix-Chen-Git-Profile-Builder',
  accept: 'application/vnd.github+json',
  ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
};

async function ghJson(url) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`GitHub API ${r.status} for ${url}`);
  return r.json();
}

const user = await ghJson(`https://api.github.com/users/${USER}`);
const repos = [];
for (let page = 1; page <= 5; page++) {
  const batch = await ghJson(`https://api.github.com/users/${USER}/repos?type=owner&per_page=100&page=${page}`);
  repos.push(...batch);
  if (batch.length < 100) break;
}

const pub = repos.filter((r) => !r.private);
const totalStars = pub.reduce((s, r) => s + (r.stargazers_count || 0), 0);
const totalForks = pub.reduce((s, r) => s + (r.forks_count || 0), 0);

const langCounts = new Map();
for (const r of pub) {
  if (!r.language) continue;
  langCounts.set(r.language, (langCounts.get(r.language) || 0) + 1);
}
const LANG_COLORS = {
  Python: '#3572A5',
  JavaScript: '#f1e05a',
  TypeScript: '#3178c6',
  'Jupyter Notebook': '#DA5B0B',
  'C++': '#f34b7d',
  R: '#198CE7',
  Shell: '#89e051',
  HTML: '#e34c26',
};
const topLangs = [...langCounts.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 6);
const langTotal = topLangs.reduce((s, [, n]) => s + n, 0) || 1;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const updated = new Date().toISOString().slice(0, 10);

function buildCard(theme) {
  const dark = theme === 'dark';
  const bg = dark ? '#0d1117' : '#ffffff';
  const cardBg = dark ? '#161b22' : '#f6f8fa';
  const border = dark ? '#30363d' : '#d0d7de';
  const fg = dark ? '#e6edf3' : '#1f2328';
  const muted = dark ? '#8b949e' : '#57606a';
  const accent = dark ? '#60a5fa' : '#2563eb';

  const stats = [
    { label: 'Public Repos', value: pub.length },
    { label: 'Total Stars', value: totalStars },
    { label: 'Total Forks', value: totalForks },
    { label: 'Followers', value: user.followers || 0 },
  ];

  const barW = 540;
  let bx = 0;
  const barSegs = topLangs.map(([lang, n]) => {
    const w = Math.max(8, Math.round((n / langTotal) * barW));
    const seg = `<rect x="${bx}" y="0" width="${w}" height="10" fill="${LANG_COLORS[lang] || '#64748b'}"/>`;
    bx += w;
    return seg;
  }).join('');

  const legend = topLangs.map(([lang, n], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = col * 184;
    const y = row * 24;
    const pct = Math.round((n / langTotal) * 100);
    return `<g transform="translate(${x}, ${y})">
      <circle cx="5" cy="5" r="4.5" fill="${LANG_COLORS[lang] || '#64748b'}"/>
      <text x="16" y="9" class="sans" font-size="12.5" fill="${fg}">${esc(lang)} <tspan fill="${muted}">${pct}%</tspan></text>
    </g>`;
  }).join('');

  const statBoxes = stats.map((st, i) => {
    const x = i * 134;
    return `<g transform="translate(${x}, 0)">
      <rect x="0" y="0" width="122" height="64" rx="10" fill="${cardBg}" stroke="${border}" stroke-width="1"/>
      <text x="15" y="30" class="sans" font-size="23" font-weight="750" fill="${accent}">${esc(st.value)}</text>
      <text x="15" y="50" class="sans" font-size="12" fill="${muted}">${esc(st.label)}</text>
    </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 172" width="1200" height="172" role="img" aria-label="GitHub Overview for ${esc(USER)}">
  <defs>
    <clipPath id="barClip"><rect x="0" y="0" width="${barW}" height="10" rx="5"/></clipPath>
    <style>
      .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; }
      .mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
    </style>
  </defs>
  <rect x="0.5" y="0.5" width="1199" height="171" rx="14" fill="${bg}" stroke="${border}" stroke-width="1"/>

  <!-- Left: GitHub Stats -->
  <g transform="translate(28, 24)">
    <text x="0" y="16" class="sans" font-size="14.5" font-weight="700" fill="${fg}">GitHub Overview</text>
    <text x="524" y="16" text-anchor="end" class="mono" font-size="11.5" fill="${muted}">auto-synced ${esc(updated)}</text>
    <g transform="translate(0, 36)">${statBoxes}</g>
  </g>

  <!-- Divider -->
  <line x1="592" y1="20" x2="592" y2="152" stroke="${border}" stroke-width="1"/>

  <!-- Right: Top Languages -->
  <g transform="translate(626, 24)">
    <text x="0" y="16" class="sans" font-size="14.5" font-weight="700" fill="${fg}">Top Public Languages</text>
    <text x="${barW}" y="16" text-anchor="end" class="mono" font-size="11.5" fill="${muted}">${pub.length} public repos</text>
    <g transform="translate(0, 38)" clip-path="url(#barClip)">
      <rect x="0" y="0" width="${barW}" height="10" fill="${cardBg}"/>
      ${barSegs}
    </g>
    <g transform="translate(0, 68)">${legend}</g>
  </g>
</svg>
`;
}

const outDir = path.resolve('assets');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'stats-dark.svg'), buildCard('dark'));
fs.writeFileSync(path.join(outDir, 'stats-light.svg'), buildCard('light'));
console.log(`Generated stats cards: repos=${pub.length} stars=${totalStars} forks=${totalForks} followers=${user.followers}`);
