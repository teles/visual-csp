import type { ChipFinding, EvaluationFinding } from './types';

/**
 * Identifies one value of one directive, so a finding can be matched to its chip.
 * Case is ignored because the evaluator lowercases keywords and schemes; neither
 * part can hold whitespace, so a space keeps them apart.
 */
export function chipFindingKey(directive: string, value: string): string {
  return `${directive.toLowerCase()} ${value.toLowerCase()}`;
}

/**
 * Index the findings raised for a specific value by chipFindingKey. Each entry
 * carries the most severe finding for that value (a lower severity number is
 * more severe) and one line per distinct finding, most severe first.
 * Findings without a value belong to the whole directive and are left out.
 */
export function indexFindingsByChip(findings: EvaluationFinding[]): Record<string, ChipFinding> {
  const byChip = new Map<string, EvaluationFinding[]>();

  for (const finding of findings) {
    if (!finding.value) continue;
    const key = chipFindingKey(finding.directive, finding.value);
    const list = byChip.get(key);
    if (list) {
      list.push(finding);
    } else {
      byChip.set(key, [finding]);
    }
  }

  const index: Record<string, ChipFinding> = {};
  for (const [key, list] of byChip) {
    const sorted = [...list].sort((a, b) => a.severity - b.severity);
    const descriptions: string[] = [];
    for (const finding of sorted) {
      const line = `${finding.severityLabel}: ${finding.description}`;
      if (!descriptions.includes(line)) descriptions.push(line);
    }
    index[key] = {
      severity: sorted[0].severity,
      severityLabel: sorted[0].severityLabel,
      descriptions,
    };
  }

  return index;
}
