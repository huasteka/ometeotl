// Forwards hook events to the hooks a submodule declares in its own .claude/settings.json.
//
// Claude Code only loads .claude/settings.json from the directory it was started in. When
// Claude works from this hub repo, the submodules' hooks (formatters, linters, migration
// guards, test gates) would not run. This script reads them and runs them as if Claude had
// been started inside the submodule (cwd and CLAUDE_PROJECT_DIR = the submodule).
//
// PreToolUse / PostToolUse: runs the hooks of the submodule that contains tool_input.file_path.
// Stop: runs each submodule's Stop hooks, but only for submodules with uncommitted changes.
//
// Exit code 2 from a forwarded hook (block / report to Claude) is passed through with its
// stderr, prefixed with the submodule name. Other failures are reported but don't block.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.join(__dirname, '..', '..'));
const isWindows = process.platform === 'win32';

function readSubmodules() {
  try {
    const text = fs.readFileSync(path.join(root, '.gitmodules'), 'utf8');
    return [...text.matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map((m) => m[1].replace(/\\/g, '/'));
  } catch {
    return [];
  }
}

function loadHooks(submodule, event) {
  const file = path.join(root, submodule, '.claude', 'settings.json');
  try {
    const settings = JSON.parse(fs.readFileSync(file, 'utf8'));
    return (settings.hooks && settings.hooks[event]) || [];
  } catch {
    return [];
  }
}

function matcherApplies(matcher, toolName) {
  if (!matcher || matcher === '*') return true;
  if (!toolName) return false;
  try {
    return new RegExp(`^(?:${matcher})$`).test(toolName);
  } catch {
    return matcher === toolName;
  }
}

function submoduleOf(filePath, submodules) {
  const absolute = path.resolve(root, filePath);
  let relative = path.relative(root, absolute).replace(/\\/g, '/');
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  if (isWindows) relative = relative.toLowerCase();
  return (
    submodules.find((s) => {
      const name = isWindows ? s.toLowerCase() : s;
      return relative === name || relative.startsWith(`${name}/`);
    }) || null
  );
}

function hasChanges(submodule) {
  const result = spawnSync('git', ['-C', path.join(root, submodule), 'status', '--porcelain'], {
    encoding: 'utf8',
  });
  return result.status === 0 && result.stdout.trim() !== '';
}

function runHooks(submodule, entries, toolName, rawInput) {
  const cwd = path.join(root, submodule);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: cwd.replace(/\\/g, '/') };
  let stdout = '';
  const blocking = [];

  for (const entry of entries) {
    if (!matcherApplies(entry.matcher, toolName)) continue;
    for (const hook of entry.hooks || []) {
      if (hook.type !== 'command' || !hook.command) continue;
      const result = spawnSync('bash', ['-c', hook.command], {
        cwd,
        env,
        input: rawInput,
        encoding: 'utf8',
        timeout: (hook.timeout || 60) * 1000,
      });
      if (result.stdout) stdout += result.stdout;
      if (result.error) {
        process.stderr.write(`[${submodule}] hook failed to run (${hook.command}): ${result.error.message}\n`);
      } else if (result.status === 2) {
        blocking.push(`[${submodule}] ${(result.stderr || '').trim()}`);
      } else if (result.status !== 0 && result.stderr) {
        process.stderr.write(`[${submodule}] ${result.stderr}`);
      }
    }
  }
  return { stdout, blocking };
}

let rawInput = '';
process.stdin.on('data', (chunk) => {
  rawInput += chunk;
});
process.stdin.on('end', () => {
  let input;
  try {
    input = JSON.parse(rawInput);
  } catch {
    process.exit(0);
  }

  const event = input.hook_event_name;
  const submodules = readSubmodules();
  let targets = [];

  if (event === 'PreToolUse' || event === 'PostToolUse') {
    const toolInput = input.tool_input || {};
    const filePath = toolInput.file_path || toolInput.notebook_path;
    const submodule = filePath && submoduleOf(filePath, submodules);
    if (submodule) targets = [submodule];
  } else if (event === 'Stop' || event === 'SubagentStop') {
    targets = submodules.filter((s) => loadHooks(s, event).length > 0 && hasChanges(s));
  }

  let stdout = '';
  const blocking = [];
  for (const submodule of targets) {
    const entries = loadHooks(submodule, event);
    if (entries.length === 0) continue;
    const result = runHooks(submodule, entries, input.tool_name, rawInput);
    stdout += result.stdout;
    blocking.push(...result.blocking);
  }

  if (stdout) process.stdout.write(stdout);
  if (blocking.length > 0) {
    process.stderr.write(`${blocking.join('\n\n')}\n`);
    process.exit(2);
  }
  process.exit(0);
});
