// agenttape summarize: turn a before/after accessibility snapshot into the one
// sentence a viewer needs, using fixed templates (no model, fully offline).
const STATE_KEYS = ['checked', 'expanded', 'disabled', 'pressed', 'selected'];

const nodes = (snapshot) => (snapshot?.root ? [snapshot.root] : Array.isArray(snapshot) ? snapshot : [snapshot]);

// The accessibility tree is semantics, not visibility: a node whose box lies
// entirely outside the viewport is dropped so narration never describes it.
const inViewport = (box, viewport) =>
  !box || !viewport || (box.x + box.width > 0 && box.y + box.height > 0 && box.x < viewport.width && box.y < viewport.height);

export function flatten(snapshot, options = {}, out = []) {
  for (const node of nodes(snapshot)) {
    if (!node || !inViewport(node.box, options.viewport)) continue;
    out.push({
      role: node.role ?? '',
      name: node.name ?? '',
      text: node.text ?? '',
      state: STATE_KEYS.filter((key) => node[key] !== undefined).map((key) => `${key}=${node[key]}`).join(','),
    });
    flatten(node.children ?? [], options, out);
  }
  return out;
}

const key = (node) => `${node.role}|${node.name}|${node.text}|${node.state}`;
const label = (node) => node.name || node.text || node.role;

export function diff(before, after, options = {}) {
  const old = flatten(before, options);
  const now = flatten(after, options);
  const oldKeys = new Set(old.map(key));
  const newKeys = new Set(now.map(key));
  const appeared = now.filter((node) => !oldKeys.has(key(node)));
  const removed = old.filter((node) => !newKeys.has(key(node)));
  // A counter is a name that only changed its digits ("07 / 08" -> "08 / 08").
  const counters = [];
  for (const gone of removed) {
    const same = appeared.find(
      (node) => node.role === gone.role && node.name.replace(/\d+/g, '#') === gone.name.replace(/\d+/g, '#') && /\d/.test(gone.name),
    );
    if (same) counters.push({ from: gone.name, to: same.name });
  }
  return { appeared, removed, counters };
}

const countered = (result, node) => result.counters.some((c) => c.to === node.name || c.from === node.name);
const REGIONS = new Set(['dialog', 'alertdialog', 'region', 'heading', 'status', 'alert', 'group', 'list', 'tabpanel']);

export function sentence(result) {
  if (result.counters.length) return `The counter moved to ${result.counters[0].to}.`;
  const disabled = result.appeared.find((node) => node.state.includes('disabled=true'));
  if (disabled) return `${label(disabled)} is now disabled.`;
  const enabled = result.appeared.find(
    (node) => !node.state.includes('disabled') && result.removed.some((gone) => gone.role === node.role && gone.name === node.name),
  );
  if (enabled) return `${label(enabled)} is available again.`;
  const appeared = result.appeared.find((node) => !countered(result, node) && label(node));
  if (appeared) {
    const name = label(appeared);
    return REGIONS.has(appeared.role) ? `A ${appeared.role} "${name}" appeared.` : `${appeared.role} "${name}" appeared.`;
  }
  const removed = result.removed.find((node) => !countered(result, node) && label(node));
  if (removed) return `${label(removed)} disappeared.`;
  return 'The page stayed the same.';
}

// What is readable on screen right now, in document order.
export function visibleText(snapshot, options = {}) {
  return flatten(snapshot, options)
    .map((node) => node.text || node.name)
    .filter(Boolean);
}

// The page's own headline: first heading, else first multi-word text.
export function headline(snapshot, options = {}) {
  const flat = flatten(snapshot, options);
  const heading = flat.find((node) => node.role === 'heading' && node.name);
  if (heading) return heading.name;
  const text = flat.find((node) => (node.text || node.name).trim().split(/\s+/).length >= 4);
  return text && (text.text || text.name);
}

// One spoken line for an action: content first, widget state last.
export function explain(before, after, options = {}) {
  const result = diff(before, after, options);
  if (result.counters.length) return `The counter moved to ${result.counters[0].to}.`;
  const heading = result.appeared.find((node) => node.role === 'heading' && node.name);
  if (heading) return `Now showing "${heading.name}".`;
  const region = result.appeared.find((node) => REGIONS.has(node.role) && node.name);
  if (region) return `A ${region.role} "${region.name}" appeared.`;
  const current = headline(after, options);
  if (current) return `On screen: "${current}".`;
  return sentence(result);
}

// On-screen text that was not there before: the most direct thing to narrate.
export function freshText(before, after, options = {}) {
  const old = new Set(visibleText(before, options));
  return visibleText(after, options).filter((text) => !old.has(text));
}
