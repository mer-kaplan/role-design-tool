import type { RoleBrief } from '@/lib/brief-schema';

const bullets = (items: string[]) =>
  items.length > 0 ? items.map((i) => `- ${i}`).join('\n') : '- [OPEN — for recruiter]';

/**
 * Renders the structured brief into the exact Markdown shape of the
 * "ROLE BRIEF — OUTPUT TEMPLATE" in the prototype.
 *
 * We store both: the JSON (for rendering, editing and future ATS export) and
 * this Markdown copy (for copy-paste and PDF export).
 */
export function renderBriefMarkdown(b: RoleBrief): string {
  return `**Role:** ${b.role_title} · **Team:** ${b.team} · **Reports to:** ${b.reports_to} · **Level:** ${b.level}
**Type:** ${b.role_type} · **Location:** ${b.location} · **Target start:** ${b.target_start} · **Comp band:** ${b.comp_band}

> ## ★ THE GOAL (north star)
> **${b.goal}**
> *Everything below is worked backwards from this one sentence. Any requirement that can't be traced to it is flagged.*

**1. Mission (why this role exists)**
> ${b.mission}

**2. Outcomes — what success delivers**
- By 90 days, a successful hire has accomplished:
${b.outcomes_90_days.map((o) => `  - ${o}`).join('\n')}
- By 6–12 months:
${b.outcomes_6_12_months.map((o) => `  - ${o}`).join('\n')}
- 30/60/90 arc: ${b.arc_30_60_90}

**2b. Competencies derived from those outcomes (worked backwards)**
- To deliver the above, this person must be able to:
${b.derived_competencies.map((c) => `  - ${c}`).join('\n')}
- **Profile-gap flag:** ${
    b.profile_gap_flags.length > 0
      ? '\n' + b.profile_gap_flags.map((f) => `  - ${f}`).join('\n')
      : 'no material divergence surfaced.'
  }

**3. Must-haves (max ~5, derived-then-reject-tested)**
${bullets(b.must_haves)}

**4. Nice-to-haves / trainable**
${bullets(b.nice_to_haves)}

**5. Performance spectrum & benchmarks**
- Excellent looks like: ${b.performance_spectrum.excellent}
- Good looks like: ${b.performance_spectrum.good}
- Bad looks like: ${b.performance_spectrum.bad}
- Awful looks like (early tells): ${b.performance_spectrum.awful}
- People who'd crush it: ${b.benchmarks.people.join('; ') || '[OPEN — for recruiter]'}
- Work-sample calibre: ${b.benchmarks.work_sample}
- Anti-pattern (who fails here): ${b.benchmarks.anti_pattern}
- HM's most-weighted signal: ${b.benchmarks.top_signal}

**6. Sourcing signals**
- Target companies / backgrounds: ${b.sourcing_signals.target_backgrounds.join(', ') || '[OPEN — for recruiter]'}
- Adjacent backgrounds that work: ${b.sourcing_signals.adjacent_backgrounds.join(', ') || '[OPEN — for recruiter]'}
- Titles to search: ${b.sourcing_signals.titles_to_search.join(', ') || '[OPEN — for recruiter]'}
- Titles to exclude: ${b.sourcing_signals.titles_to_exclude.join(', ') || '[OPEN — for recruiter]'}

**7. The pitch (selling the role)**
- Why the best person wants this: ${b.pitch.why_the_best_person_wants_this}
- Growth path: ${b.pitch.growth_path}
- Likely objections + answers:
${b.pitch.likely_objections.map((o) => `  - ${o}`).join('\n') || '  - [OPEN — for recruiter]'}

**8. Process & decision rights**
- Interviewers + what each assesses:
${b.process.interviewers.map((i) => `  - ${i}`).join('\n') || '  - [OPEN — for recruiter]'}
- Final decision-maker + fast-yes criteria: ${b.process.decision_maker}
- Timeline / constraints: ${b.process.timeline_constraints}

**9. Calibration flags for the recruiter**
- Where the HM was vague or where market reality needs a pressure-test:
${b.calibration_flags.map((f) => `  - ${f}`).join('\n') || '  - None flagged.'}
- Open questions:
${b.open_questions.map((q) => `  - ${q}`).join('\n') || '  - None.'}
- What the HM explicitly wants challenged: ${b.wants_challenged}
`;
}
