'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createApp } = require('../server');

async function startTestServer(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'knowledge-dna-'));
  const stateFile = path.join(directory, 'workspace.json');
  const server = createApp(Object.assign({ stateFile, env: {} }, options)).listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(directory, { recursive: true, force: true });
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('health endpoint responds without exposing configured secrets', async (t) => {
  const baseUrl = await startTestServer(t, {
    env: { GEMINI_API_KEY: 'server-only-secret', FIREBASE_API_KEY: 'public-client-key' }
  });
  const health = await fetch(`${baseUrl}/api/health`);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const config = await fetch(`${baseUrl}/api/config`);
  const body = await config.json();
  assert.equal(body.aiConfigured, true);
  assert.equal(body.firebase.apiKey, 'public-client-key');
  assert.equal(JSON.stringify(body).includes('server-only-secret'), false);
});

test('workspace can be saved and loaded with validated data', async (t) => {
  const baseUrl = await startTestServer(t);
  const initial = await fetch(`${baseUrl}/api/state`);
  assert.deepEqual(await initial.json(), { materials: [], streak: 0, lastActive: '' });

  const workspace = {
    materials: [{
      id: 'test-path',
      title: 'Feedback loops',
      source: 'Feedback loops help explain how systems change over time.',
      flashcards: [{ question: 'What is a loop?', answer: 'A relationship that feeds back.' }]
    }],
    streak: 4,
    lastActive: '2026-11-27'
  };
  const saved = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(workspace)
  });
  assert.deepEqual(await saved.json(), { saved: true });
  const loaded = await fetch(`${baseUrl}/api/state`);
  assert.deepEqual(await loaded.json(), workspace);
});

test('workspace endpoint rejects malformed paths and oversized source data', async (t) => {
  const baseUrl = await startTestServer(t);
  const invalid = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ materials: [{ id: 'broken' }] })
  });
  assert.equal(invalid.status, 400);

  const tooLarge = await fetch(`${baseUrl}/api/learn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Large source', source: 'x'.repeat(40001) })
  });
  assert.equal(tooLarge.status, 400);
});

test('Firebase mode never serves or accepts shared local workspace data', async (t) => {
  const baseUrl = await startTestServer(t, {
    env: { FIREBASE_API_KEY: 'public-client-key' }
  });
  const initial = await fetch(`${baseUrl}/api/state`);
  assert.deepEqual(await initial.json(), { materials: [], streak: 0, lastActive: '' });

  const response = await fetch(`${baseUrl}/api/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ materials: [], streak: 0, lastActive: '' })
  });
  assert.equal(response.status, 401);
});

test('learning-path endpoint returns recall and application prompts without an AI key', async (t) => {
  const baseUrl = await startTestServer(t, { env: {} });
  const response = await fetch(`${baseUrl}/api/learn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Feedback loops',
      source: 'Feedback loops describe how a system response can reinforce or counteract an initial change. Delays can hide the effects of an intervention.',
      goal: 'Choose a useful intervention'
    })
  });
  assert.equal(response.status, 200);
  const path = await response.json();
  assert.ok(path.concepts.length > 0);
  assert.ok(path.flashcards.length >= 2);
  assert.ok(path.application.length > 20);
});

test('assessment labels guided feedback and rejects blank answers', async (t) => {
  const baseUrl = await startTestServer(t, { env: {} });
  const input = {
    question: 'What is a balancing loop?',
    reference: 'A loop that counteracts a change.',
    source: 'A balancing loop counteracts change and tends to stabilize a system.',
    answer: 'A thermostat cuts off the heat at the target temperature.'
  };
  async function assess(payload) {
    return fetch(baseUrl + '/api/assess', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
  }
  const valid = await assess(input);
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).mode, 'self');
  assert.equal((await assess({ ...input, answer: ' ' })).status, 400);
});

test('multipart PDF upload extracts selectable text and rejects non-PDF files', async (t) => {
  const baseUrl = await startTestServer(t, { env: {} });
  const sentence = 'Feedback loops describe how changes affect a system over time.';
  const stream = 'BT /F1 12 Tf 30 100 Td (' + sentence + ') Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  const xref = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n';
  pdf += offsets.slice(1).map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  async function upload(source) {
    const body = new FormData();
    body.append('pdf', new Blob([source], { type: 'application/pdf' }), 'sample.pdf');
    return fetch(baseUrl + '/api/pdf', { method: 'POST', body });
  }
  const response = await upload(pdf);
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  assert.match((await response.json()).source, /Feedback loops describe/);
  assert.equal((await upload('plain text')).status, 400);
});



test('AI status probes generation and reports a rejected credential without leaking provider error text', async (t) => {
  let probes = 0;
  const baseUrl = await startTestServer(t, { geminiClient: { models: {
    async generateContent() {
      probes += 1;
      throw Object.assign(new Error('private provider diagnostic'), { status: 401 });
    }
  } } });
  const first = await fetch(baseUrl + '/api/ai/status');
  const status = await first.json();
  assert.equal(status.state, 'credential_rejected');
  assert.ok(Date.parse(status.checkedAt));
  assert.equal(JSON.stringify(status).includes('private provider diagnostic'), false);
  assert.deepEqual(await (await fetch(baseUrl + '/api/ai/status')).json(), status);
  assert.equal(probes, 1);
});

test('teach-back assessment passes learner context and returns only source-grounded misconception excerpts', async (t) => {
  const source = 'A balancing loop counteracts change and stabilizes a system.';
  const answer = 'A balancing loop amplifies change.';
  const nextStep = 'Use a thermostat example to explain what happens at the target temperature.';
  const baseUrl = await startTestServer(t, { geminiClient: { models: {
    async generateContent(request) {
      const input = JSON.parse(request.contents);
      assert.equal(input.stage, 'Explain');
      assert.equal(input.goal, 'Teach feedback loops to a teammate');
      assert.equal(request.config.responseMimeType, 'application/json');
      return { text: JSON.stringify({
        accuracy: 0, reasoning: 1, strength: 'You named the right concept.',
        gap: 'Explain what happens when the target is reached.', nextStep, sourceEvidence: source,
        misconceptions: [
          { claim: answer, correction: 'It counteracts the change.', evidence: source },
          { claim: answer, correction: 'Unsupported example.', evidence: 'An invented source quote.' }
        ]
      }) };
    }
  } } });
  const response = await fetch(baseUrl + '/api/assess', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, answer, reference: source, question: 'Teach balancing loops.',
      stage: 'Explain', goal: 'Teach feedback loops to a teammate' })
  });
  const result = await response.json();
  assert.equal(result.mode, 'gemini');
  assert.equal(result.accuracy, 0);
  assert.equal(result.reasoning, 1);
  assert.equal(result.nextStep, nextStep);
  assert.deepEqual(result.misconceptions.map((item) => item.evidence), [source]);
  assert.equal((await (await fetch(baseUrl + '/api/ai/status')).json()).state, 'connected');
});

test('AI status reports guided-only configuration when a key is absent', async (t) => {
  const baseUrl = await startTestServer(t);
  assert.deepEqual(await (await fetch(baseUrl + '/api/ai/status')).json(), { state: 'not_configured', checkedAt: null });
});



test('Gemini credential failure routes grounded extraction and assessment to Groq structured output', async (t) => {
  const source = 'A balancing loop counteracts change and tends to stabilize a system.';
  const answer = 'A balancing loop amplifies change.';
  const modes = [];
  let geminiCalls = 0;
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'test-only', AI_PRIMARY_PROVIDER: 'gemini' },
    geminiClient: { models: { async generateContent() {
      geminiCalls += 1;
      throw Object.assign(new Error('rejected test credential'), { status: 401 });
    } } },
    groqFetch: async (url, options) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      const body = JSON.parse(options.body);
      assert.equal(body.model, 'openai/gpt-oss-20b');
      assert.equal(body.response_format.type, 'json_schema');
      const format = body.response_format.json_schema;
      assert.equal(format.strict, true);
      assert.equal(format.schema.additionalProperties, false);
      assert.deepEqual(format.schema.required, Object.keys(format.schema.properties));
      const input = JSON.parse(body.messages[1].content);
      let result;
      if (input.stage) {
        modes.push('assessment');
        assert.equal(input.stage, 'Explain');
        assert.equal(input.goal, 'Teach a teammate');
        result = {
          accuracy: 0, reasoning: 1, strength: 'You named the concept.',
          gap: 'Explain the direction of the effect.', sourceEvidence: source,
          nextStep: 'Describe how a thermostat responds at its target.',
          misconceptions: [{ claim: answer, correction: 'It counteracts change.', evidence: source }]
        };
      } else {
        modes.push('extraction');
        result = {
          summary: source, concepts: ['Balancing loop', 'Stability'], sourceQuotes: [source],
          relationships: [{ from: 'Balancing loop', to: 'Stability', label: 'promotes' }],
          flashcards: ['Recall', 'Connect', 'Explain'].map(type => ({ type, question: type + ' the idea.', answer: source })),
          application: 'When would you use a balancing loop?', applicationAnswer: source
        };
      }
      return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
    }
  });
  const post = async (route, body) => {
    const response = await fetch(baseUrl + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    return response.json();
  };
  const path = await post('/api/learn', { title: 'Balancing loops', source, goal: 'Teach a teammate' });
  assert.equal(path.mode, 'groq');
  assert.deepEqual(path.sourceQuotes, [source]);
  const feedback = await post('/api/assess', { stage: 'Explain', source, answer,
    question: 'Teach balancing loops.', reference: source, goal: 'Teach a teammate' });
  assert.equal(feedback.mode, 'groq');
  assert.equal(feedback.accuracy, 0);
  assert.equal(feedback.misconceptions[0].evidence, source);
  const status = await (await fetch(baseUrl + '/api/ai/status')).json();
  assert.equal(status.provider, 'groq');
  assert.equal(status.state, 'connected');
  assert.deepEqual(modes, ['extraction', 'assessment']);
  assert.equal(geminiCalls, 1);
});

test('ungrounded Groq assessment uses guided mode without manufacturing scores', async (t) => {
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'test-only' },
    groqFetch: async () => Response.json({ choices: [{ message: { content: JSON.stringify({
      accuracy: 4, reasoning: 4, strength: 'Complete.', gap: 'None.', nextStep: 'Review.',
      sourceEvidence: 'This evidence does not exist.', misconceptions: []
    }) } }] })
  });
  const response = await fetch(baseUrl + '/api/assess', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: 'A thermostat turns off heating at its target temperature.',
      answer: 'A thermostat stops the heating.', question: 'Explain the thermostat.',
      reference: 'It turns the heating off at its target temperature.'
    })
  });
  const result = await response.json();
  assert.equal(result.mode, 'self');
  assert.equal(result.accuracy, undefined);
  assert.equal(result.reasoning, undefined);
  const status = await (await fetch(baseUrl + '/api/ai/status')).json();
  assert.equal(status.state, 'invalid_response');
  assert.equal(status.provider, 'groq');
});



test('adaptive and multilingual assessment only accepts evidenced concept results and corrections', async (t) => {
  const source = 'A thermostat turns off the heater when the target temperature is reached.';
  const answer = 'लक्ष्य तापमान पर हीटर बंद हो जाता है।';
  const oldClaim = 'The heater keeps running at the target.';
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'test-only' },
    groqFetch: async (url, options) => {
      const body = JSON.parse(options.body);
      const input = JSON.parse(body.messages[1].content);
      assert.equal(input.language, 'hi');
      assert.equal(input.level, 'expert');
      assert.match(body.messages[0].content, /Hindi.*precise technical/);
      const concept = { concept: 'Thermostat', score: 4, learnerExcerpt: answer, evidence: source,
        feedback: 'सही।', activity: 'उदाहरण दें।' };
      const correction = { claim: oldClaim, learnerExcerpt: answer, evidence: source };
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        accuracy: 4, reasoning: 3, strength: 'सही।', gap: 'कारण बताएं।', nextStep: 'उदाहरण दें।',
        sourceEvidence: source, misconceptions: [], conceptResults: [
          concept, { ...concept, concept: 'Unknown concept' }, { ...concept, concept: 'Heater', evidence: 'Invented source.' }
        ], resolvedClaims: [correction, { ...correction, claim: 'Unknown claim.' }]
      }) } }] });
    }
  });
  const response = await fetch(baseUrl + '/api/assess', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3002' },
    body: JSON.stringify({ source, answer, reference: source, question: 'Explain the thermostat.',
      stage: 'Explain', level: 'expert', language: 'hi', concepts: ['Thermostat', 'Heater'],
      previousClaims: [oldClaim] })
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:3002');
  const result = await response.json();
  assert.equal(result.mode, 'groq');
  assert.deepEqual(result.conceptResults.map((item) => item.concept), ['Thermostat']);
  assert.deepEqual(result.resolvedClaims.map((item) => item.claim), [oldClaim]);
  assert.equal(result.sourceEvidence, source);
});



test('detailed provider failure falls back to a grounded rubric without unsupported concept scores', async (t) => {
  const source = 'A thermostat turns off heating when its target temperature is reached.';
  const answer = 'The heater turns off at the target temperature.';
  const requests = [];
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'test-only' },
    groqFetch: async (url, options) => {
      const body = JSON.parse(options.body);
      const input = JSON.parse(body.messages[1].content);
      requests.push({ detailed: Boolean(input.concepts?.length), format: body.response_format.type });
      if (input.concepts?.length) return Response.json({ error: { code: 'json_validate_failed' } }, { status: 400 });
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        accuracy: 4, reasoning: 3, strength: 'Correct mechanism.', gap: 'Give an example.',
        nextStep: 'Explain the temperature change in your own words.', sourceEvidence: source, misconceptions: []
      }) } }] });
    }
  });
  const response = await fetch(baseUrl + '/api/assess', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, answer, reference: source, question: 'Explain the thermostat.',
      stage: 'Explain', concepts: ['Thermostat'] })
  });
  const result = await response.json();
  assert.equal(result.mode, 'groq');
  assert.equal(result.accuracy, 4);
  assert.equal(result.conceptResults, undefined);
  assert.deepEqual(requests, [
    { detailed: true, format: 'json_schema' },
    { detailed: true, format: 'json_object' },
    { detailed: false, format: 'json_schema' }
  ]);
});



test('audio transcription supports all three languages and rejects unsupported input', async (t) => {
  const languages = [];
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'transcription-test-key' },
    groqFetch: async (url, options) => {
      assert.equal(url, 'https://api.groq.com/openai/v1/audio/transcriptions');
      assert.equal(options.body.get('model'), 'whisper-large-v3');
      assert.equal(options.body.get('file').name, 'answer.wav');
      languages.push(options.body.get('language'));
      return Response.json({ text: 'Test transcript.' });
    }
  });
  async function upload(language, filename = 'speech.wav') {
    const form = new FormData();
    form.append('language', language);
    form.append('audio', new Blob(['RIFF test audio'], { type: 'audio/wav' }), filename);
    return fetch(baseUrl + '/api/transcribe', { method: 'POST', headers: { Origin: 'http://localhost:3002' }, body: form });
  }
  for (const language of ['en', 'kn', 'hi']) {
    const response = await upload(language);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:3002');
    assert.deepEqual(await response.json(), { text: 'Test transcript.' });
  }
  assert.equal((await upload('fr')).status, 400);
  assert.equal((await upload('en', 'note.txt')).status, 400);
  assert.deepEqual(languages, ['en', 'kn', 'hi']);
});



test('localized path repairs mixed-language answers and graph labels without rewriting source quotes', async (t) => {
  const source = 'A thermostat turns the heater off when the target temperature is reached.';
  const base = {
    summary: 'The thermostat keeps temperature stable.',
    concepts: ['Thermostat', 'Heater'],
    relationships: [{ from: 'Thermostat', to: 'Heater', label: 'controls' }],
    sourceQuotes: [source],
    flashcards: ['Recall', 'Connect', 'Explain'].map(type => ({ type, question: 'How does it work?', answer: 'It switches the heater off.' })),
    application: 'What should happen at the target?', applicationAnswer: 'Turn off the heater.'
  };
  const calls = [];
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'test-only' },
    groqFetch: async (url, options) => {
      const body = JSON.parse(options.body);
      const input = JSON.parse(body.messages[1].content);
      assert.equal(input.language, 'kn');
      calls.push(input);
      const result = input.lines ? { lines: input.lines.map(({text}) => ({
        Thermostat: 'ಥರ್ಮೋಸ್ಟಾಟ್', Heater: 'ಹೀಟರ್', controls: 'ನಿಯಂತ್ರಿಸುತ್ತದೆ'
      })[text] || 'ತಾಪಮಾನ ನಿಯಂತ್ರಣವನ್ನು ವಿವರಿಸಿ.') } : base;
      return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
    }
  });
  const response = await fetch(baseUrl + '/api/learn', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Feedback loops', language: 'kn', source })
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.contentLanguage, 'kn');
  assert.deepEqual(result.sourceQuotes, [source]);
  assert.deepEqual(result.relationships, [{ from: 'ಥರ್ಮೋಸ್ಟಾಟ್', to: 'ಹೀಟರ್', label: 'ನಿಯಂತ್ರಿಸುತ್ತದೆ' }]);
  for (const field of [result.summary, result.application, result.applicationAnswer,
    ...result.flashcards.flatMap(card => [card.question, card.answer])]) assert.match(field, /\p{Script=Kannada}/u);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].source, undefined);
});


test('Arcade validates five distinct Groq answer keys and source references', async (t) => {
  const source = 'The basin collects water that flows toward a shared outlet.';
  let valid = true;
  const baseUrl = await startTestServer(t, {
    env: { GROQ_API_KEY: 'server-only' },
    groqFetch: async (_url, request) => {
      const body = JSON.parse(request.body);
      const input = JSON.parse(body.messages[1].content);
      assert.equal(input.level, 'expert');
      assert.equal(input.weak[0], 'Outlet');
      const items = Array.from({ length: 5 }, (_, i) => ({
        prompt: 'Practice item ' + i, concept: 'Outlet', answer: 'Outlet',
        distractors: ['Inlet', 'Lake', valid ? 'Field' : 'outlet'],
        explanation: 'Water moves to a common outlet.',
        quote: valid ? source : 'Invented evidence text.',
        citation: 0
      }));
      return Response.json({ choices: [{ message: { content: JSON.stringify({ items }) } }] });
    }
  });
  const play = (excerpts) => fetch(baseUrl + '/api/arcade', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'quiz', title: 'Watersheds', level: 'expert', language: 'en',
      weak: ['Outlet'], excerpts })
  });
  assert.equal((await play([{ text: 'short' }])).status, 400);
  const result = await play([{ text: source, page: 9, section: 2 }]);
  assert.equal(result.status, 200);
  const game = await result.json();
  assert.equal(game.mode, 'groq');
  assert.equal(game.items.length, 5);
  assert.equal(game.items[0].page, 9);
  assert.equal(game.items[0].section, 2);
  valid = false;
  assert.equal((await play([{ text: source }])).status, 503);
});
