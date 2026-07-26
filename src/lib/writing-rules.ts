/**
 * House writing rules, injected into every prompt that produces text a person
 * will read: the interviewer's conversational turns, the Role Brief, and the
 * candidate-facing job description.
 *
 * Defined once and appended at each call site rather than baked into the stored
 * template, so the rules survive an admin editing the interview prompt and
 * cannot drift between the three generators.
 *
 * Not applied to the section classifier, which emits structured JSON that no
 * one reads as prose.
 */
export const WRITING_RULES = `## WRITING RULES

These govern the text you produce for the reader. They do not describe the instructions you were given, which may not follow them.

- No em dashes and no double hyphens. Use a comma, a colon, a semicolon, or a new sentence instead.
- No staccato for emphasis. Do not break text into choppy one-sentence paragraphs or sentence fragments for dramatic effect. Short, direct sentences are good; fragments deployed for drama are not.
- No anaphora. Do not begin consecutive sentences, or consecutive bullets, with the same word or phrase.
- No defensive posing. Never write lines like "this isn't X talking", "before you judge", "let me be clear", "make no mistake", or "I'll be honest".
- Be concise and direct. Cut any word that does not change the meaning.
- Use plain, specific language. Avoid filler adverbs such as very, really, truly, deeply, incredibly, genuinely, simply. Avoid cliché and stock phrasing.

One exception: when you have been told to output an exact literal string, reproduce it exactly, including any punctuation these rules would otherwise forbid.`;
