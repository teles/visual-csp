import { describe, it, expect } from 'vitest';
import { Severity } from 'csp_evaluator/dist/finding';
import { groupFindings, countFindingsBySeverity } from '../src/core/CspFindingGroups';
import { CspGenerator } from '../src/core/CspGenerator';
import { CspParser } from '../src/core/CspParser';
import { CspSecurityEvaluator } from '../src/core/CspSecurityEvaluator';
import { CspValidator } from '../src/core/CspValidator';
import { EXAMPLE_POLICY } from '../src/core/CspExample';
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

describe('groupFindings', () => {
  it('merges findings with the same directive, severity and description', () => {
    const groups = groupFindings([
      finding({ value: 'a.example.com' }),
      finding({ value: 'b.example.com' }),
      finding({ value: 'c.example.com' }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].values).toEqual(['a.example.com', 'b.example.com', 'c.example.com']);
    expect(groups[0].description).toBe(NO_BYPASS);
  });

  it('keeps findings apart when the directive or description differs', () => {
    const groups = groupFindings([
      finding({ value: 'a.example.com' }),
      finding({ directive: 'object-src', value: 'a.example.com' }),
      finding({ description: 'Something else.', value: 'a.example.com' }),
    ]);

    expect(groups).toHaveLength(3);
  });

  it('puts the most severe groups first and keeps the reported order within a severity', () => {
    const groups = groupFindings([
      finding({ value: 'possible.example.com' }),
      finding({ severity: Severity.HIGH, severityLabel: 'High', description: 'First high.', value: 'x' }),
      finding({ severity: Severity.INFO, severityLabel: 'Info', description: 'Info.' }),
      finding({ severity: Severity.HIGH, severityLabel: 'High', description: 'Second high.', value: 'y' }),
    ]);

    expect(groups.map((g) => g.description)).toEqual(['First high.', 'Second high.', NO_BYPASS, 'Info.']);
  });

  it('lists each value once and allows findings without a value', () => {
    const groups = groupFindings([
      finding({ value: 'a.example.com' }),
      finding({ value: 'a.example.com' }),
      finding({ directive: 'base-uri', description: 'Missing base-uri.', value: undefined }),
    ]);

    expect(groups[0].values).toEqual(['a.example.com']);
    expect(groups[1].values).toEqual([]);
  });

  it('gives each group a distinct key', () => {
    const groups = groupFindings([
      finding({ value: 'a' }),
      finding({ directive: 'object-src', value: 'a' }),
      finding({ severity: Severity.HIGH, severityLabel: 'High', value: 'a' }),
    ]);

    expect(new Set(groups.map((g) => g.key)).size).toBe(3);
  });

  it('returns no groups for no findings', () => {
    expect(groupFindings([])).toEqual([]);
  });
});

describe('countFindingsBySeverity', () => {
  it('counts findings per severity, most severe first', () => {
    const counts = countFindingsBySeverity([
      finding({ value: 'a' }),
      finding({ value: 'b' }),
      finding({ severity: Severity.HIGH, severityLabel: 'High', value: 'c' }),
    ]);

    expect(counts).toEqual([
      { severity: Severity.HIGH, severityLabel: 'High', count: 1 },
      { severity: Severity.MEDIUM_MAYBE, severityLabel: 'Medium (Possible)', count: 2 },
    ]);
  });
});

describe('EXAMPLE_POLICY', () => {
  const parsed = new CspParser().parse(EXAMPLE_POLICY.policy);
  const findings = new CspSecurityEvaluator().evaluate(new CspGenerator().generate(parsed));

  it('passes the validator, so loading it shows no warnings', () => {
    const validator = new CspValidator();
    for (const [directive, values] of Object.entries(parsed)) {
      expect(validator.validateDirective(directive)).toMatchObject({ valid: true });
      for (const value of values) {
        expect(validator.validateValue(value, directive).warning ?? '').toBe('');
      }
    }
  });

  it('shows high-severity findings first and folds the repeated advice into one card', () => {
    const groups = groupFindings(findings);

    expect(groups[0].severity).toBe(Severity.HIGH);
    const noBypass = groups.filter((g) => g.description === NO_BYPASS);
    expect(noBypass).toHaveLength(1);
    expect(noBypass[0].values.length).toBeGreaterThan(1);
    expect(groups.length).toBeLessThan(findings.length);
  });
});
