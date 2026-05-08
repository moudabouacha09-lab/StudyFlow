const fs = require('fs');
const file = 'components/hunter/hunter-system-ui.tsx';
let content = fs.readFileSync(file, 'utf8');
content = content.split('Platform.select({ ios: "Courier New", default: "monospace" })').join('"Orbitron"');
fs.writeFileSync(file, content);
