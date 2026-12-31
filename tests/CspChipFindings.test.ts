import { describe, it, expect } from 'vitest';
import { Severity } from 'csp_evaluator/dist/finding';
import { chipFindingKey, indexFindingsByChip } from '../src/core/CspChipFindings';
import { CspSecurityEvaluator } from '../src/core/CspSecurityEvaluator';
import type { EvaluationFinding } from '../src/core/types';

const NO_BYPASS = "No bypass found; make sure that this URL doesn't serve JSONP replies or Angular libraries.";

function finding(overrides: Partial<EvaluationFinding>): EvaluationFinding {
  return {
    directive: 'script-src',
    description: NO_BYPASS,
    severity: Severity.MEDIUM_MAYBE,
    severityLabel: 'Medium (Possible)',
    ...overrides,
  };
}

describe('chipFindingKey', () => {
  it('ignores case, since the evaluator lowercases keywords', () => {
    expect(chipFindingKey('Script-Src', "'Unsafe-Inline'")).toBe(chipFindingKey('script-src', "'unsafe-inline'"));
  });

  it('keeps the same value apart in different directives', () => {
    expect(chipFindingKey('script-src', '*.example.com')).not.toBe(chipFindingKey('img-src', '*.example.com'));
  });
});

describe('indexFindingsByChip', () => {
  it('indexes each finding under its directive and value', () => {
    const index = indexFindingsByChip([
      finding({ value: 'a.example.com' }),
      finding({ directive: 'object-src', value: "'self'", description: 'Restrict object-src.' }),
    ]);

    expect(Object.keys(index)).toHaveLength(2);
    expect(index[chipFindingKey('script-src', 'a.example.com')]).toEqual({
      severity: Severity.MEDIUM_MAYBE,
      severityLabel: 'Medium (Possible)',
      descriptions: [`Medium (Possible): ${NO_BYPASS}`],
    });
    expect(index[chipFindingKey('object-src', "'self'")].descriptions).toEqual([
      'Medium (Possible): Restrict object-src.',
    ]);
  });

  it('keeps the most severe finding of a value and lists every finding, most severe first', () => {
    const index = indexFindingsByChip([
      finding({ value: '*.example.com' }),
      finding({
        value: '*.example.com',
        description: 'Hosts JSONP endpoints.',
        severity: Severity.HIGH,
        severityLabel: 'High',
      }),
    ]);

    expect(index[chipFindingKey('script-src', '*.example.com')]).toEqual({
      severity: Severity.HIGH,
      severityLabel: 'High',
      descriptions: ['High: Hosts JSONP endpoints.', `Medium (Possible): ${NO_BYPASS}`],
    });
  });

  it('lists a repeated finding once', () => {
    const index = indexFindingsByChip([finding({ value: 'a.example.com' }), finding({ value: 'a.example.com' })]);

    expect(index[chipFindingKey('script-src', 'a.example.com')].descriptions).toHaveLength(1);
  });

  it('leaves out findings that are about a whole directive', () => {
    const index = indexFindingsByChip([
      finding({ directive: 'object-src', description: 'Missing object-src.', value: undefined }),
    ]);

    expect(index).toEqual({});
  });

  it('matches the values of a real evaluation to the policy as written', () => {
    const policy = "script-src 'self' 'UNSAFE-INLINE' *.google.com plausible.io; object-src 'self';";
    const index = indexFindingsByChip(new CspSecurityEvaluator().evaluate(policy));

    expect(index[chipFindingKey('script-src', "'UNSAFE-INLINE'")].severityLabel).toBe('High');
    expect(index[chipFindingKey('script-src', '*.google.com')].severityLabel).toBe('High');
    expect(index[chipFindingKey('script-src', 'plausible.io')].severityLabel).toBe('Medium (Possible)');
    expect(index[chipFindingKey('object-src', "'self'")]).toBeDefined();
  });
});
