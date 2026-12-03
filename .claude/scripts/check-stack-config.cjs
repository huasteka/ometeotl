// Cross-checks the stack configuration that has to agree across files:
//   .gitmodules, docker-compose.yml, k8s/*.yaml, pahtecatl/config/{default,development}.toml,
//   db-migration/init.sh and docker-create-images.sh.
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

// --- k8s manifests: per file, a list of { kind, name, image, containerPort, port, targetPort }
function parseK8s(text) {
  return text.split(/^---\s*$/m).map((doc) => ({
    kind: (doc.match(/^kind:\s*(\S+)/m) || [])[1],
    name: (doc.match(/^metadata:\s*\n\s+name:\s*(\S+)/m) || [])[1],
    image: (doc.match(/^\s+image:\s*(\S+)/m) || [])[1],
    containerPort: Number((doc.match(/containerPort:\s*(\d+)/) || [])[1]) || undefined,
    port: Number((doc.match(/^\s+port:\s*(\d+)/m) || [])[1]) || undefined,
    targetPort: Number((doc.match(/targetPort:\s*(\d+)/) || [])[1]) || undefined,
  }));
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

// 3. k8s manifests agree with compose.
const k8sDir = path.join(root, 'k8s');
const k8sFiles = fs.existsSync(k8sDir) ? fs.readdirSync(k8sDir).filter((f) => /\.ya?ml$/.test(f)) : [];
for (const [name, svc] of Object.entries(compose)) {
  const file = k8sFiles.find((f) => f.replace(/\.ya?ml$/, '') === name);
  if (!file) {
    warn(`k8s: no manifest for compose service "${name}" (expected k8s/${name}.yaml)`);
    continue;
  }
  const docs = parseK8s(read(`k8s/${file}`));
  const deployment = docs.find((d) => d.kind === 'Deployment');
  const service = docs.find((d) => d.kind === 'Service');
  const [hostPort, containerPort] = svc.ports[0] || [];
  if (deployment && containerPort && deployment.containerPort !== containerPort) {
    error(`k8s/${file}: containerPort ${deployment.containerPort} != compose container port ${containerPort}`);
  }
  if (service && containerPort && service.targetPort !== containerPort) {
    error(`k8s/${file}: Service targetPort ${service.targetPort} != compose container port ${containerPort}`);
  }
  if (service && hostPort && service.port !== hostPort) {
    warn(`k8s/${file}: Service port ${service.port} != compose host port ${hostPort}`);
  }
  if (svc.context && deployment) {
    const expected = `murilocosta/huasteka-${svc.context}`;
    if (!deployment.image || deployment.image.split(':')[0] !== expected) {
      error(`k8s/${file}: image "${deployment.image}" but expected "${expected}"`);
    }
  }
}

// 4. Every database referenced in compose is created by init.sh.
const initSh = read('db-migration/init.sh') || '';
const created = new Set([...initSh.matchAll(/CREATE DATABASE\s+(\w+)/gi)].map((m) => m[1]));
for (const [name, svc] of Object.entries(compose)) {
  for (const env of svc.environment) {
    const m = env.match(/^(?:DATABASE_NAME|DB_DATABASE)=(\w+)$/) || env.match(/^[\w]+=.*postgres(?:ql)?:\/\/[^/]+\/(\w+)/);
    if (m && !created.has(m[1])) error(`db-migration/init.sh: database "${m[1]}" used by ${name} is never created`);
  }
}

// 5. docker-create-images.sh builds and pushes every submodule.
const imagesSh = read('docker-create-images.sh') || '';
for (const sub of submodules) {
  if (!new RegExp(`docker build[^\\n]*\\./${sub}\\b`).test(imagesSh)) {
    warn(`docker-create-images.sh: does not build "${sub}"`);
  }
}

for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(`\n${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length > 0 ? 1 : 0);
