import type { Audit } from "./audit";
import { SOURCES } from "./published";

const escape = (text: string) => text.replace(/[\\&%$#_{}~^]/g, (c) => (c === "\\" ? "\\textbackslash{}" : c === "~" ? "\\textasciitilde{}" : c === "^" ? "\\textasciicircum{}" : `\\${c}`)).replace(/ρ/g, "$\\rho$").replace(/γ/g, "$\\gamma$");
const number = (n: number | null, digits: number) => (n === null ? "--" : n.toFixed(digits));

/** The scorecard as a booktabs table. Every row says what it was compared with, because the two kinds of comparison prove different things. */
export function toLatex(audit: Audit, city: string, population: string): string {
  const rows: string[] = [];
  const row = (...cells: string[]) => rows.push(`${cells.join(" & ")} \\\\`);
  const heading = (text: string) => rows.push(`\\multicolumn{4}{l}{\\emph{${text}}} \\\\`);
  if (audit.published) {
    heading("Against published statistics");
    for (const d of audit.published.distributions) row(escape(d.name), number(d.jsd, 3), number(d.wasserstein, 2), d.use !== "test" ? (d.use === "fitted" ? "fitted" : "other scope") : d.passes ? "pass" : "fail");
    for (const a of audit.published.averages) row(`${escape(a.name)}: ${number(a.model, a.digits)} vs.\\ ${number(a.published, a.digits)}${a.unit && `~${a.unit}`}`, "--", "--", a.passes ? "pass" : "fail");
    rows.push("\\midrule");
  }
  heading(audit.standIn ? "Second draw of the same settings against the reference population" : "Against the reference population");
  for (const m of audit.measures) row(m.name, `${number(m.jsd, 4)} (${number(m.jsdByChance, 4)})`, m.wasserstein === null ? "--" : `${number(m.wasserstein, 3)} (${number(m.wassersteinByChance, 3)})`, m.withinChance ? "same" : "differs");
  rows.push("\\midrule");
  heading("Nearest-neighbour privacy audit");
  row(`Closer than ${audit.privacy.threshold.toFixed(0)}~m to someone in the reference`, `\\multicolumn{2}{r}{${(100 * audit.privacy.tooClose).toFixed(1)}\\%}`, audit.privacy.passes ? "pass" : "fail");
  row("Exact copies", `\\multicolumn{2}{r}{${audit.privacy.copies}}`, audit.privacy.copies ? "fail" : "pass");
  return `% Needs \\usepackage{booktabs}
\\begin{table}[t]
\\centering
\\caption{Fidelity and privacy of the population \`\`${escape(population)}'' (${escape(city)}, ${audit.people} people). JSD in bits, $W_1$ in km. In brackets: what two draws of one city stay below, 99\\% for all measures together, from 999 permutations.${audit.published ? ` Published statistics: ${escape([...new Set([...audit.published.distributions, ...audit.published.averages].map((x) => SOURCES[x.source].name))].join("; "))}.` : " No published reference was available for this city."}}
\\begin{tabular}{lrrl}
\\toprule
Measure & JSD & $W_1$ & Result \\\\
\\midrule
${rows.join("\n")}
\\bottomrule
\\end{tabular}
\\end{table}
`;
}
