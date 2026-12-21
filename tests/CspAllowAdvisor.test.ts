import { describe, it, expect } from 'vitest';
import { suggestAllowChange, newHighFindings } from '../src/core/CspAllowAdvisor';
import { CspUrlMatcher } from '../src/core/CspUrlMatcher';
import { CspGenerator } from '../src/core/CspGenerator';
import { CspSecurityEvaluator } from '../src/core/CspSecurityEvaluator';
import type { CspDirectives, ResourceType } from '../src/core/types';

const matcher = new CspUrlMatcher();
const PAGE = 'https://shop.example.com';

function advise(directives: CspDirectives, url: string, type: ResourceType, page: string | undefined = PAGE) {
  const result = matcher.match(directives, url, type, page);
  return { result, suggestion: suggestAllowChange(directives, result, page) };
}

/** Every option must actually make the browser accept the URL. */
function expectEveryOptionAllows(directives: CspDirectives, url: string, type: ResourceType, page: string | undefined = PAGE) {
  const { suggestion } = advise(directives, url, type, page);
  expect(suggestion?.options.length).toBeGreaterThan(0);
  for (const option of suggestion!.options) {
    expect(matcher.match(option.directives, url, type, page).allowed, option.title).toBe(true);
  }
}

describe('suggestAllowChange', () => {
  it('returns null for a URL that is already allowed', () => {
    const { suggestion } = advise({ 'script-src': ["'self'"] }, 'https://shop.example.com/app.js', 'script');
    expect(suggestion).toBeNull();
  });

  it('adds the origin to the directive that decided, plus a wildcard alternative', () => {
    const directives = { 'default-src': ["'self'"], 'script-src': ["'self'"] };
    const { suggestion } = advise(directives, 'https://cdn.vendor.com/lib.js', 'script');

    expect(suggestion!.options.map((o) => o.title)).toEqual([
      'Add https://cdn.vendor.com to script-src',
      'Add https://*.vendor.com to script-src',
    ]);
    expect(suggestion!.options[0].values).toEqual(["'self'", 'https://cdn.vendor.com']);
    expect(suggestion!.options[0].directives['default-src']).toEqual(["'self'"]);
    expectEveryOptionAllows(directives, 'https://cdn.vendor.com/lib.js', 'script');
  });

  it("creates the specific directive with the fallback's values instead of losing them", () => {
    const directives = { 'default-src': ["'self'", 'https://assets.example.com'], 'object-src': ["'none'"] };
    const { suggestion } = advise(directives, 'https://cdn.vendor.com/lib.js', 'script');
    const [precise, wildcard, broader] = suggestion!.options;

    expect(precise.title).toBe("Create script-src with default-src's values plus https://cdn.vendor.com");
    expect(precise.values).toEqual(["'self'", 'https://assets.example.com', 'https://cdn.vendor.com']);
    expect(Object.keys(precise.directives)).toEqual(['default-src', 'script-src', 'object-src']);
    expect(precise.detail).toContain('keeps default-src');
    expect(wildcard.id).toBe('wildcard');
    expect(broader.title).toBe('Add https://cdn.vendor.com to default-src');
    expect(broader.detail).toContain('images');
    expect(broader.detail).not.toContain('plugins');
    expectEveryOptionAllows(directives, 'https://cdn.vendor.com/lib.js', 'script');
  });

  it("does not copy 'none' when the fallback allows nothing", () => {
    const directives = { 'default-src': ["'none'"] };
    const { suggestion } = advise(directives, 'https://img.vendor.com/a.png', 'img');

    expect(suggestion!.options[0].title).toBe('Create img-src with https://img.vendor.com');
    expect(suggestion!.options[0].values).toEqual(['https://img.vendor.com']);
    expectEveryOptionAllows(directives, 'https://img.vendor.com/a.png', 'img');
  });

  it("replaces 'none' instead of keeping it next to the new source", () => {
    const directives = { 'default-src': ["'self'"], 'img-src': ["'none'"] };
    const { suggestion } = advise(directives, 'https://img.vendor.com/a.png', 'img');

    expect(suggestion!.options[0].title).toBe("Replace 'none' in img-src with https://img.vendor.com");
    expect(suggestion!.options[0].values).toEqual(['https://img.vendor.com']);
    expectEveryOptionAllows(directives, 'https://img.vendor.com/a.png', 'img');
  });

  it("explains nonces and hashes when 'strict-dynamic' makes host sources useless", () => {
    const directives = { 'script-src': ["'nonce-abc'", "'strict-dynamic'"] };
    const { suggestion } = advise(directives, 'https://cdn.vendor.com/lib.js', 'script');

    expect(suggestion!.options).toEqual([]);
    expect(suggestion!.advice[0]).toContain("'strict-dynamic'");
    expect(suggestion!.advice[0]).toContain('nonce');
  });

  it("uses 'self' for the page's own origin and skips the wildcard", () => {
    const directives = { 'default-src': ["'none'"], 'connect-src': ['https://api.vendor.com'] };
    const { suggestion } = advise(directives, '/api/items', 'connect');

    expect(suggestion!.options.map((o) => o.title)).toEqual(["Add 'self' to connect-src"]);
    expectEveryOptionAllows(directives, '/api/items', 'connect');
  });

  it('edits directives that never fall back to default-src', () => {
    const directives = { 'default-src': ["'self'"], 'frame-ancestors': ["'self'"] };
    const { suggestion } = advise(directives, 'https://partner.example.org', 'frame-ancestors');

    expect(suggestion!.options[0].title).toBe('Add https://partner.example.org to frame-ancestors');
    expectEveryOptionAllows(directives, 'https://partner.example.org', 'frame-ancestors');
  });

  it('uses a scheme source for data: and blob: URLs', () => {
    const directives = { 'img-src': ["'self'"] };
    const { suggestion } = advise(directives, 'data:image/png;base64,AAAA', 'img');

    expect(suggestion!.options.map((o) => o.source)).toEqual(['data:']);
    expectEveryOptionAllows(directives, 'data:image/png;base64,AAAA', 'img');
  });

  it('keeps a non-default port and offers no wildcard for single-label hosts', () => {
    const directives = { 'connect-src': ["'self'"] };
    const { suggestion } = advise(directives, 'http://localhost:3000/api', 'connect', 'http://localhost:5173');

    expect(suggestion!.options.map((o) => o.source)).toEqual(['http://localhost:3000']);
    expectEveryOptionAllows(directives, 'http://localhost:3000/api', 'connect', 'http://localhost:5173');
  });

  it('creates worker-src when workers fall back to script-src', () => {
    const directives = { 'script-src': ["'self'", "'unsafe-inline'"] };
    const { suggestion } = advise(directives, 'https://workers.vendor.com/w.js', 'worker');

    expect(suggestion!.options[0].directive).toBe('worker-src');
    expect(suggestion!.options[0].values).toEqual(["'self'", "'unsafe-inline'", 'https://workers.vendor.com']);
    expect(suggestion!.options[suggestion!.options.length - 1].title).toBe('Add https://workers.vendor.com to script-src');
    expectEveryOptionAllows(directives, 'https://workers.vendor.com/w.js', 'worker');
  });

  it('warns that an http: resource on an https: page stays blocked as mixed content', () => {
    const { suggestion } = advise({ 'img-src': ["'self'"] }, 'http://img.vendor.com/a.png', 'img');
    expect(suggestion!.advice.some((a) => a.includes('mixed content'))).toBe(true);
  });

  it('does not warn about mixed content when upgrade-insecure-requests rewrites the URL', () => {
    const directives = { 'img-src': ["'self'"], 'upgrade-insecure-requests': [] };
    const { suggestion } = advise(directives, 'http://img.vendor.com/a.png', 'img');

    expect(suggestion!.advice).toEqual([]);
    expect(suggestion!.options[0].source).toBe('https://img.vendor.com');
  });
});

describe('newHighFindings', () => {
  const generator = new CspGenerator();
  const evaluator = new CspSecurityEvaluator();

  it('reports the high finding that allowing a bypass-prone host would add', () => {
    const directives = { 'script-src': ["'self'"], 'object-src': ["'none'"], 'base-uri': ["'none'"] };
    const { suggestion } = advise(directives, 'https://www.google.com/recaptcha/api.js', 'script');
    const before = evaluator.evaluate(generator.generate(directives));
    const after = evaluator.evaluate(generator.generate(suggestion!.options[0].directives));

    const added = newHighFindings(before, after);
    expect(added).toHaveLength(1);
    expect(added[0].description).toContain('www.google.com');
  });

  it('ignores findings that were already there and lower severities', () => {
    const directives = { 'script-src': ["'self'", "'unsafe-inline'"], 'object-src': ["'none'"] };
    const before = evaluator.evaluate(generator.generate(directives));
    const after = evaluator.evaluate(generator.generate({ ...directives, 'script-src': [...directives['script-src'], 'https://cdn.vendor.com'] }));

    expect(newHighFindings(before, after)).toEqual([]);
  });
});
