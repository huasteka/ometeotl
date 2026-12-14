// Cross-checks the stack configuration that has to agree across files:
//   .gitmodules, docker-compose.yml, pahtecatl/config/{default,development}.toml
//   and db-migration/init.sh.
// No dependencies: the parsers below only understand the simple layout these files use.
// Usage: node .claude/scripts/check-stack-config.cjs     Exit code 1 if any ERROR is found.

const fs = require('fs');
const path = require('path');

const root = path.resolve(process.env.CLAUDE_PROJECT_DIR || path.join(__dirname, '..', '..'));
const read = (p) => {
  try {
    return fs.readFileSync(path.join(root, p), 'utf8').replace(/\r/g, '');
  } catch {
    return null;
  }
};

const errors = [];
const warnings = [];
const error = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

// --- .gitmodules
const submodules = [...(read('.gitmodules') || '').matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)].map((m) => m[1]);

// --- docker-compose.yml: services -> { context, image, ports[[host, container]], environment[], depends_on[] }
function parseCompose(text) {
  const services = {};
  let inServices = false;
  let current = null;
  let key = null;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) {
      inServices = /^services:\s*$/.test(line);
      current = null;
      continue;
    }
    if (!inServices) continue;
    let m;
    if ((m = line.match(/^ {2}([\w.-]+):\s*$/))) {
      current = services[m[1]] = { ports: [], environment: [], depends_on: [] };
      key = null;
    } else if (current && (m = line.match(/^ {4}([\w_-]+):\s*(.*)$/))) {
      key = m[1];
      if (key === 'image') current.image = m[2].trim();
    } else if (current && (m = line.match(/^ {6}context:\s*(\S+)/))) {
      current.context = m[1].replace(/^\.\//, '');
    } else if (current && key && (m = line.match(/^\s+-\s*"?([^"]+?)"?\s*$/))) {
      if (key === 'ports') {
        const p = m[1].match(/^(\d+):(\d+)$/);
        if (p) current.ports.push([Number(p[1]), Number(p[2])]);
      } else if (key === 'environment' || key === 'depends_on') {
        current[key].push(m[1]);
      }
    }
  }
  return services;
}

// --- gateway TOML: [proxies.<name>] target_service / target_port
function parseProxies(text) {
  const proxies = {};
  let current = null;
  for (const line of (text || '').split('\n')) {
    let m;
    if ((m = line.match(/^\[proxies\.([\w-]+)\]/))) current = proxies[m[1]] = {};
    else if (current && (m = line.match(/^target_service\s*=\s*"([^"]*)"/))) current.service = m[1];
    else if (current && (m = line.match(/^target_port\s*=\s*(\d+)/))) current.port = Number(m[1]);
  }
  return proxies;
}

const composeText = read('docker-compose.yml');
if (!composeText) {
  console.error('docker-compose.yml not found');
  process.exit(1);
}
const compose = parseCompose(composeText);
const byContext = Object.fromEntries(
  Object.entries(compose)
    .filter(([, s]) => s.context)
    .map(([name, s]) => [s.context, name]),
);

// 1. Every submodule is built by a compose service.
for (const sub of submodules) {
  if (!byContext[sub]) error(`compose: no service builds submodule "${sub}"`);
}

// 2. Gateway proxies match compose (development.toml = container hostnames/ports,
//    default.toml = localhost and host ports).
const gatewayService = byContext.pahtecatl;
const devProxies = parseProxies(read('pahtecatl/config/development.toml'));
const defProxies = parseProxies(read('pahtecatl/config/default.toml'));
for (const [name, proxy] of Object.entries(devProxies)) {
  const host = (proxy.service || '').replace(/^https?:\/\//, '');
  const svc = compose[host];
  if (!svc) {
    error(`gateway development.toml: proxy "${name}" targets "${host}", which is not a compose service`);
    continue;
  }
  const containerPorts = svc.ports.map((p) => p[1]);
  if (!containerPorts.includes(proxy.port)) {
    error(`gateway development.toml: proxy "${name}" uses port ${proxy.port}, but ${host} exposes container port(s) ${containerPorts.join(', ') || 'none'}`);
  }
  if (gatewayService && !compose[gatewayService].depends_on.includes(host)) {
    warn(`compose: ${gatewayService} does not depend_on ${host} (proxied as "${name}")`);
  }
  const def = defProxies[name];
  if (!def) {
    error(`gateway default.toml: missing [proxies.${name}]`);
  } else if (!svc.ports.map((p) => p[0]).includes(def.port)) {
    warn(`gateway default.toml: proxy "${name}" uses port ${def.port}, but ${host} is published on host port(s) ${svc.ports.map((p) => p[0]).join(', ')}`);
  }
}
for (const name of Object.keys(defProxies)) {
  if (!devProxies[name]) error(`gateway development.toml: missing [proxies.${name}] (present in default.toml)`);
}

// 3. Every database referenced in compose is created by init.sh.
const initSh = read('db-migration/init.sh') || '';
const created = new Set([...initSh.matchAll(/CREATE DATABASE\s+(\w+)/gi)].map((m) => m[1]));
for (const [name, svc] of Object.entries(compose)) {
  for (const env of svc.environment) {
    const m = env.match(/^(?:DATABASE_NAME|DB_DATABASE)=(\w+)$/) || env.match(/^[\w]+=.*postgres(?:ql)?:\/\/[^/]+\/(\w+)/);
    if (m && !created.has(m[1])) error(`db-migration/init.sh: database "${m[1]}" used by ${name} is never created`);
  }
}

for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length > 0 ? 1 : 0);
