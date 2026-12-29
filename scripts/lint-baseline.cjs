// Fail on new ESLint findings while the existing, explicitly listed debt is addressed.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const baseline = require('../.github/eslint-baseline.json');

const root = path.resolve(__dirname, '..');
const cli = path.join(path.dirname(require.resolve('eslint/package.json')), 'bin', 'eslint.js');
const run = spawnSync(process.execPath, [cli, 'src', '--format', 'json'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});
if (run.error || (run.status !== 0 && run.status !== 1)) {
  console.error(run.error || run.stderr || `ESLint failed with status ${run.status}`);
  process.exit(1);
}
let reports;
try {
  reports = JSON.parse(run.stdout);
} catch {
  console.error('Could not parse ESLint output:', run.stderr || run.stdout);
  process.exit(1);
}
const counts = {};
for (const report of reports) {
  const file = path.relative(root, report.filePath).split(path.sep).join('/');
  for (const message of report.messages) {
    const key = `${file}|${message.ruleId ?? 'parse-error'}|${message.severity}`;
    counts[key] = (counts[key] || 0) + 1;
  }
}
let regressions = 0;
for (const [key, count] of Object.entries(counts)) {
  const allowed = baseline[key] || 0;
  if (count > allowed) {
    console.error(`New ESLint findings: ${key} (${count}, baseline ${allowed})`);
    regressions += count - allowed;
  }
}
const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
console.log(`ESLint: ${total} findings (${total - regressions} within baseline); ${regressions} new findings.`);
if (total) console.log('Existing findings are tracked in .github/eslint-baseline.json.');
if (regressions) process.exit(1);
