const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const input = path.join(root, 'CHANGELOG.md');
const output = path.join(root, 'src', 'data', 'release-notes.generated.json');
const content = `${JSON.stringify(fs.readFileSync(input, 'utf8'), null, 2)}\n`;
fs.mkdirSync(path.dirname(output), { recursive: true });
if (!fs.existsSync(output) || fs.readFileSync(output, 'utf8') !== content) {
  fs.writeFileSync(output, content);
}
