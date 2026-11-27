const { execFileSync } = require('child_process');
const fs = require('fs');
const NODE = 'C:/Users/suling/.workbuddy/binaries/node/versions/22.22.2-3/node.exe';
let out = '', note = '';
try {
    out = execFileSync(NODE, ['scripts/verify-editor-model.mjs'], { encoding: 'utf8' });
    note = 'exit-ok';
} catch (e) {
    out = (e.stdout || '') + '\n[stderr]\n' + (e.stderr || '') + (e.message ? '\n[message] ' + e.message : '');
    note = 'exit-fail status=' + e.status;
}
try {
    fs.writeFileSync('vem-fail.txt', Buffer.from(note + '\n' + out, 'utf8'));
} catch (e2) {
    fs.writeFileSync('C:/Users/suling/Desktop/2/vem-fail.txt', 'write-error ' + e2.message, 'utf8');
}
