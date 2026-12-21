import type { EvaluationFinding, FindingCount, FindingGroup } from './types';

/**
 * Merge findings that share a directive, severity and description into one group,
 * most severe first. Severity values are ordered so that a lower number is more
 * severe (High = 10 ... Info = 60); within a severity, groups keep the order the
 * evaluator reported them in.
 */
export function groupFindings(findings: EvaluationFinding[]): FindingGroup[] {
  const groups = new Map<string, FindingGroup>();

  for (const finding of findings) {
    const key = `${finding.severity}|${finding.directive}|${finding.description}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        directive: finding.directive,
        description: finding.description,
        severity: finding.severity,
        severityLabel: finding.severityLabel,
        values: [],
      };
      groups.set(key, group);
    }
    if (finding.value && !group.values.includes(finding.value)) {
      group.values.push(finding.value);
    }
  }

  return [...groups.values()].sort((a, b) => a.severity - b.severity);
}

/**
 * Count findings per severity, most severe first.
 */
export function countFindingsBySeverity(findings: EvaluationFinding[]): FindingCount[] {
  const counts = new Map<number, FindingCount>();

  for (const finding of findings) {
    const count = counts.get(finding.severity);
    if (count) {
      count.count += 1;
    } else {
      counts.set(finding.severity, {
        severity: finding.severity,
        severityLabel: finding.severityLabel,
        count: 1,
      });
    }
  }

  return [...counts.values()].sort((a, b) => a.severity - b.severity);
}
