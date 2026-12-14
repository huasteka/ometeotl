// SessionStart hook: print a short status of every submodule so Claude starts the session
// knowing which services have local work, are on a detached HEAD, or have moved away from
// the commit the hub records. Read-only and local: it never fetches.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.join(__dirname, '..', '..'));

function git(args, cwd = root) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

let submodules = [];
try {
  const text = fs.readFileSync(path.join(root, '.gitmodules'), 'utf8');
  submodules = [...text.matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map((m) => m[1]);
} catch {
  process.exit(0);
}

// `git submodule status` prefix: '+' = checked-out commit differs from the hub's pointer,
// '-' = not initialized, 'U' = merge conflict.
const pointerState = {};
for (const line of (git(['submodule', 'status']) || '').split('\n')) {
  const match = line.match(/^([ +\-U])[0-9a-f]+ (\S+)/);
  if (match) pointerState[match[2]] = match[1];
}

const rows = [];
for (const submodule of submodules) {
  const dir = path.join(root, submodule);
  if (pointerState[submodule] === '-') {
    rows.push(`- ${submodule}: not initialized (git submodule update --init ${submodule})`);
    continue;
  }
  const notes = [];
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], dir);
  notes.push(branch === 'HEAD' ? 'detached HEAD' : `branch ${branch}`);
  const dirty = git(['status', '--porcelain'], dir);
  if (dirty) notes.push(`${dirty.split('\n').length} uncommitted file(s)`);
  if (branch && branch !== 'HEAD') {
    const ahead = git(['rev-list', '--count', '@{u}..HEAD'], dir);
    if (ahead && ahead !== '0') notes.push(`${ahead} unpushed commit(s)`);
  }
  if (pointerState[submodule] === '+') notes.push('differs from hub pointer');
  if (pointerState[submodule] === 'U') notes.push('pointer merge conflict');
  rows.push(`- ${submodule}: ${notes.join(', ')}`);
}

const hubDirty = git(['status', '--porcelain', '--ignore-submodules=all']);
process.stdout.write(
  `Submodule status (local, not fetched):\n${rows.join('\n')}\n` +
    (hubDirty ? `Hub repo has uncommitted non-submodule changes:\n${hubDirty}\n` : ''),
);
