'use strict';

const { z } = require('zod');

const kinds = ['quiz', 'rapid', 'match', 'flash'];
const field = (max) => z.string().trim().min(1).max(max);
const kindsSchema = z.enum(kinds);
const inputSchema = z.object({
  kind: kindsSchema,
  title: field(100),
  language: z.enum(['en', 'kn', 'hi']),
  level: z.enum(['beginner', 'intermediate', 'expert']),
  weak: z.array(field(140)).max(8),
  excerpts: z.array(z.object({
    text: field(5500), concept: field(180).optional(),
    page: z.number().int().positive().optional(), section: z.number().int().positive().optional()
  })).min(1).max(18)
}).refine(({ excerpts }) => {
  const source = excerpts.map(({ text }) => text).join(' ');
  return source.length <= 12000 && (source.match(/[\p{L}\p{N}]/gu) || []).length >= 30;
});

const guidance = {
  quiz: 'Write five distinct questions with exactly one correct answer and three plausible but incorrect distractors. Explain why the correct answer follows from the cited excerpt.',
  rapid: 'Write five distinct, unambiguous statements with at least one true and one false statement. Give the answer as exactly true or false, and explain the source-grounded fact that confirms or refutes each statement.',
  match: 'Write five distinct concept names as prompts. Each answer is a distinct definition. Each concept must map to exactly one definition, and each definition must distinguish that concept from the other four.',
  flash: 'Write five distinct active-recall flashcards with short questions and source-grounded model answers. The learner will compare their recall to the revealed answer.'
};
const normalize = (value) => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
const distinct = (values) => new Set(values.map(normalize)).size === values.length;

function registerArcade(app, ai, limit, preferenceInstruction, localizeFields) {
  app.post('/api/arcade', limit, async (request, response) => {
    const parsed = inputSchema.safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error: 'Choose a learning path with at least 30 readable source characters or concept excerpts.' });
    if (!ai.groqConfigured) return response.status(503).json({ error: 'Knowledge Arcade requires a working Groq connection.' });
    const input = parsed.data;
    const item = z.object({
      prompt: field(450), concept: field(120),
      answer: input.kind === 'rapid' ? z.enum(['true', 'false']) : field(450),
      ...(input.kind === 'quiz' ? { distractors: z.array(field(350)).length(3) } : {}),
      explanation: field(600), quote: z.string().trim().min(8).max(550),
      citation: z.number().int().min(0).max(input.excerpts.length - 1)
    });
    const schema = z.object({ items: z.array(item).length(5) });
    const instruction = guidance[input.kind] +
      ' Use only the supplied excerpts. Prioritize weak concepts when directly supported. For every item, copy a short consecutive phrase from the supplied original excerpt exactly, without ellipses, added punctuation, or translating it. Give the zero-based citation index of its excerpt. For Rapid Fire keep the answer enum in English.';
    const validate = ({ items }) => {
      const supported = distinct(items.map(({ prompt }) => prompt)) &&
        (input.kind !== 'match' || (distinct(items.map(({ concept }) => concept)) && distinct(items.map(({ answer }) => answer)))) &&
        (input.kind !== 'rapid' || new Set(items.map(({ answer }) => answer)).size === 2) &&
        items.every(({ answer, distractors }) => !distractors || distinct([answer, ...distractors]));
      if (!supported) throw new SyntaxError('Arcade responses were invalid');
      return { items: items.map(({ citation, ...entry }) => {
        const matches = ({ text }) => normalize(text).includes(normalize(entry.quote));
        const excerpt = matches(input.excerpts[citation]) ? input.excerpts[citation] : input.excerpts.find(matches);
        if (!excerpt) throw new SyntaxError('Arcade evidence did not match an excerpt');
        const { page, section } = excerpt;
        return { ...entry, ...(page ? { page } : {}), ...(section ? { section } : {}) };
      }) };
    };
    const generate = (settings) => ai.generate(instruction + preferenceInstruction(settings), settings, schema,
      validate, false, undefined, undefined, 'groq');
    let result = await generate(input);
    if (!result && input.language !== 'en') result = await generate({ ...input, language: 'en' });
    if (result) {
      const fields = result.items.flatMap((entry) => [[entry, 'prompt', 450], [entry, 'concept', 120],
        [entry, 'explanation', 600], ...(input.kind === 'rapid' ? [] : [[entry, 'answer', 450]]),
        ...(entry.distractors || []).map((_, index) => [entry.distractors, index, 350])]);
      if (!await localizeFields(ai, input, fields, 'groq') ||
          !distinct(result.items.map(({ prompt }) => prompt)) ||
          (input.kind === 'match' && (!distinct(result.items.map(({ concept }) => concept)) ||
            !distinct(result.items.map(({ answer }) => answer)))) ||
          result.items.some(({ answer, distractors }) => distractors && !distinct([answer, ...distractors]))) {
        result = null;
      } else if (input.kind === 'match') {
        result.items.forEach((entry) => { entry.prompt = entry.concept; });
      }
    }
    if (!result) return response.status(503).json({ error: 'Groq could not generate five source-grounded items. Try again or choose a path with more supporting material.' });
    return response.json(result);
  });
}

module.exports = { registerArcade };
