'use strict';

const { z } = require('zod');

const field = (max) => z.string().trim().min(1).max(max);
const schema = z.object({
  question: field(1200), title: field(100),
  language: z.enum(['en', 'kn', 'hi']),
  level: z.enum(['beginner', 'intermediate', 'expert']),
  excerpts: z.array(z.object({
    text: field(1800), page: z.number().int().positive().optional(),
    section: z.number().int().positive().optional()
  })).min(1).max(5),
  previous: z.array(z.object({ question: field(1200), answer: field(900) })).max(3)
});
const output = z.object({
  answer: field(900),
  supported: z.boolean(),
  citations: z.array(z.object({ excerpt: z.number().int().min(0).max(4), quote: z.string().trim().min(8).max(300) })).max(4)
});
const normalize = (value) => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

function registerCopilot(app, ai, limit, preferenceInstruction, localizeFields) {
  app.post('/api/copilot', limit, async (request, response) => {
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error: 'Choose a learning path with readable source text and enter a question up to 1,200 characters.' });
    if (!ai.groqConfigured) return response.status(503).json({ error: 'DNA Copilot needs a working Groq connection.' });
    const input = parsed.data;
    const instruction = 'You are DNA Copilot, a concise learning tutor. Answer the latest question using only the excerpts for facts about this learning material. Previous messages help interpret follow-ups but do not count as evidence. Clearly label illustrative examples. ' +
      'If supported, set supported=true and cite a short consecutive phrase copied exactly from each relevant excerpt. Use its zero-based excerpt index. Keep source quotes in the original language. ' +
      'If the available excerpts are insufficient, set supported=false and citations=[] and explain what is missing or ask a clarifying question. Keep answer under 900 characters.' +
      preferenceInstruction(input);
    const result = await ai.generate(instruction, input, output, (value) => {
      if (!value.supported) return { answer: value.answer, supported: false, citations: [] };
      const citations = new Map();
      for (const { excerpt, quote } of value.citations) {
        const matches = (entry) => entry && normalize(entry.text).includes(normalize(quote));
        const source = matches(input.excerpts[excerpt]) ? input.excerpts[excerpt] : input.excerpts.find(matches);
        if (!source) continue;
        const { page, section } = source;
        citations.set(quote, { quote, ...(page ? { page } : {}), ...(section ? { section } : {}) });
      }
      if (!citations.size) throw new SyntaxError('Copilot citations did not match the excerpts');
      return { answer: value.answer, supported: true, citations: [...citations.values()] };
    }, false, undefined, undefined, 'groq');
    if (!result || !await localizeFields(ai, input, [[result, 'answer', 900]], 'groq')) {
      return response.status(503).json({ error: 'Copilot could not complete an answer. Try again or ask about a more specific section.' });
    }
    response.set('Cache-Control', 'no-store').json(result);
  });
}

module.exports = { registerCopilot };
