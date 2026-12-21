import { Severity } from 'csp_evaluator/dist/finding';
import { EFFECTIVE_DIRECTIVE, FALLBACKS } from './CspUrlMatcher';
import type {
  AllowOption,
  AllowSuggestion,
  CspDirectives,
  EvaluationFinding,
  ResourceType,
  UrlMatchResult,
} from './types';
import { RESOURCE_TYPE_OPTIONS } from './types';

/**
 * The directive people usually write for each kind of request. Scripts and
 * styles are checked against script-src-elem and style-src-elem first, but a
 * policy normally sets script-src and style-src, which also cover inline code.
 */
const USUAL_DIRECTIVE: Record<ResourceType, string> = {
  script: 'script-src',
  style: 'style-src',
  img: 'img-src',
  font: 'font-src',
  connect: 'connect-src',
  media: 'media-src',
  object: 'object-src',
  frame: 'frame-src',
  worker: 'worker-src',
  manifest: 'manifest-src',
  'form-action': 'form-action',
  'frame-ancestors': 'frame-ancestors',
  'base-uri': 'base-uri',
};

const NETWORK_SCHEMES = new Set(['http', 'https', 'ws', 'wss']);
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Suggest how to change a policy so that a URL the tester blocked is allowed.
 *
 * Handles the traps of editing a CSP by hand: a directive that is missing
 * falls back to another one (often default-src), so creating it with only the
 * new source would block everything the fallback used to allow; 'none' must
 * be replaced rather than kept next to a source; and 'strict-dynamic' makes
 * browsers ignore host sources for scripts in the HTML.
 *
 * @returns null when the URL is already allowed or no directive applies.
 */
export function suggestAllowChange(
  directives: CspDirectives,
  result: UrlMatchResult,
  pageUrl?: string
): AllowSuggestion | null {
  if (result.allowed || !result.appliedDirective) return null;

  const type = result.resourceType;
  const applied = result.appliedDirective;
  const appliedValues = directives[applied] ?? [];
  const target = parseUrl(result.testedUrl);
  const page = parseUrl(pageUrl?.trim() ?? '');
  if (!target) return null;

  const advice: string[] = [];
  addMixedContentAdvice(target, page, type, directives, advice);

  if (type === 'script' && appliedValues.some((v) => v.toLowerCase() === "'strict-dynamic'")) {
    advice.unshift(
      `${applied} uses 'strict-dynamic', so browsers ignore host sources for a <script src> written in the HTML. ` +
        'Give the tag the policy nonce (nonce="...") instead. ' +
        'Scripts loaded by an already trusted script need no change.'
    );
    return { options: [], advice };
  }

  const source = sourceFor(target, page);
  const usual = USUAL_DIRECTIVE[type];
  const options: AllowOption[] = [];

  if (applied === usual || applied === EFFECTIVE_DIRECTIVE[type]) {
    // The directive that decided is already specific to this kind of request: extend it.
    options.push(extend(directives, applied, source, 'precise', preciseDetail(applied, appliedValues)));
    const wildcard = source === "'self'" ? null : wildcardFor(target);
    if (wildcard) options.push(extend(directives, applied, wildcard, 'wildcard', wildcardDetail(target)));
  } else {
    // The request falls back to a shared directive (default-src, child-src, script-src).
    // Create the specific one, keeping what the fallback allowed.
    options.push(create(directives, usual, applied, source, 'precise', type));
    const wildcard = source === "'self'" ? null : wildcardFor(target);
    if (wildcard) options.push(create(directives, usual, applied, wildcard, 'wildcard', type, `Like the option above, with a wildcard. ${wildcardDetail(target)}`));
    options.push(extend(directives, applied, source, 'broader', broaderDetail(directives, applied)));
  }

  return { options, advice };
}

/**
 * Findings of high severity that a change would add, so the editor can warn
 * before the change is applied.
 */
export function newHighFindings(before: EvaluationFinding[], after: EvaluationFinding[]): EvaluationFinding[] {
  const severe = (f: EvaluationFinding) => f.severity === Severity.HIGH || f.severity === Severity.HIGH_MAYBE;
  const key = (f: EvaluationFinding) => `${f.severity}|${f.directive}|${f.description}|${f.value ?? ''}`;
  const known = new Set(before.filter(severe).map(key));
  return after.filter((f) => severe(f) && !known.has(key(f)));
}

function extend(
  directives: CspDirectives,
  directive: string,
  source: string,
  id: string,
  detail: string
): AllowOption {
  const current = directives[directive] ?? [];
  const onlyNone = current.every((v) => v.toLowerCase() === "'none'");
  const values = [...current.filter((v) => v.toLowerCase() !== "'none'"), source];
  const title = onlyNone && current.length > 0
    ? `Replace 'none' in ${directive} with ${source}`
    : `Add ${source} to ${directive}`;
  return { id, title, detail, directive, source, values, directives: { ...directives, [directive]: values } };
}

function create(
  directives: CspDirectives,
  directive: string,
  copyFrom: string,
  source: string,
  id: string,
  type: ResourceType,
  detailOverride?: string
): AllowOption {
  const kept = (directives[copyFrom] ?? []).filter((v) => v.toLowerCase() !== "'none'");
  const values = [...kept, source];
  const label = typeLabel(type);
  const detail =
    detailOverride ??
    `${directive} is not set, so ${label} follow ${copyFrom}. ` +
      (kept.length > 0
        ? `The new ${directive} keeps ${copyFrom}'s values, or ${label} it allowed would be blocked.`
        : `${copyFrom} allows nothing, so the new ${directive} only needs the new source.`);
  const title = kept.length > 0
    ? `Create ${directive} with ${copyFrom}'s values plus ${source}`
    : `Create ${directive} with ${source}`;
  return { id, title, detail, directive, source, values, directives: insertAfter(directives, copyFrom, directive, values) };
}

/** Insert a new directive right after the one it was copied from, keeping the policy readable. */
function insertAfter(directives: CspDirectives, after: string, name: string, values: string[]): CspDirectives {
  const result: CspDirectives = {};
  for (const [key, list] of Object.entries(directives)) {
    result[key] = list;
    if (key === after) result[name] = values;
  }
  if (!(name in result)) result[name] = values;
  return result;
}

/** The narrowest source expression that allows the URL. */
function sourceFor(url: URL, page: URL | null): string {
  const scheme = url.protocol.slice(0, -1).toLowerCase();
  if (!NETWORK_SCHEMES.has(scheme)) return `${scheme}:`;
  if (page && url.origin === page.origin) return "'self'";
  return `${scheme}://${url.host.toLowerCase()}`;
}

/** *.example.com for cdn.example.com, when the host has a parent domain worth covering. */
function wildcardFor(url: URL): string | null {
  const scheme = url.protocol.slice(0, -1).toLowerCase();
  if (!NETWORK_SCHEMES.has(scheme)) return null;
  const host = url.hostname.toLowerCase();
  if (IPV4.test(host) || host.startsWith('[')) return null;
  const labels = host.split('.');
  if (labels.length < 3) return null;
  const port = url.port ? `:${url.port}` : '';
  return `${scheme}://*.${labels.slice(1).join('.')}${port}`;
}

function preciseDetail(directive: string, values: string[]): string {
  if (values.length === 0 || values.every((v) => v.toLowerCase() === "'none'")) {
    return `${directive} allows nothing right now, so the new source replaces 'none'.`;
  }
  return `Changes only ${directive}.`;
}

function wildcardDetail(url: URL): string {
  const parent = url.hostname.split('.').slice(1).join('.');
  return `The wildcard covers every subdomain of ${parent}, but not ${parent} itself. Use it if the resource moves between subdomains.`;
}

function broaderDetail(directives: CspDirectives, directive: string): string {
  const affected = RESOURCE_TYPE_OPTIONS.filter(({ value }) => {
    const effective = EFFECTIVE_DIRECTIVE[value];
    const chain = FALLBACKS[effective] ?? [effective];
    return chain.find((name) => name in directives) === directive;
  }).map(({ value }) => typeLabel(value));
  const list = affected.length > 0 ? `: ${affected.join(', ')}` : '';
  return `Shorter, but every request type that falls back to ${directive} would accept it too${list}.`;
}

function addMixedContentAdvice(
  url: URL,
  page: URL | null,
  type: ResourceType,
  directives: CspDirectives,
  advice: string[]
): void {
  if (!page || type === 'frame-ancestors' || type === 'form-action' || type === 'base-uri') return;
  const scheme = url.protocol.slice(0, -1).toLowerCase();
  const insecure = scheme === 'http' || scheme === 'ws';
  if (page.protocol === 'https:' && insecure && !('upgrade-insecure-requests' in directives)) {
    advice.push(`Even with this change, browsers block ${scheme}: requests from an https: page as mixed content. Load the https: version instead.`);
  }
}

function typeLabel(type: ResourceType): string {
  const labels: Record<ResourceType, string> = {
    script: 'scripts',
    style: 'stylesheets',
    img: 'images',
    font: 'fonts',
    connect: 'fetch/XHR/WebSocket requests',
    media: 'audio and video',
    object: 'plugins',
    frame: 'iframes',
    worker: 'workers',
    manifest: 'web app manifests',
    'form-action': 'form submissions',
    'frame-ancestors': 'pages embedding this site',
    'base-uri': '<base href> values',
  };
  return labels[type];
}

function parseUrl(value: string): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
