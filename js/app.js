(function () {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const STORAGE_KEY = 'knowledge-dna-workspace';
  const seed = {
    materials: [{
      id: 'sample-systems-thinking',
      title: 'Systems thinking at work',
      sourceType: 'Sample path',
      source: 'Systems thinking means looking beyond individual events to understand the structures and feedback loops that create them. A reinforcing loop amplifies change: better service can attract more users, whose feedback improves the service further. A balancing loop pushes a system toward stability, such as a thermostat reducing heat when a room reaches its target. Delays between an action and its result often cause people to overcorrect. To improve a system, identify the outcome you want, map the relationships that influence it, look for a high-leverage change, and observe the result before changing course.',
      summary: 'Understand how feedback loops, delays, and leverage points shape the outcomes we see—and how to choose a useful intervention.',
      concepts: ['Feedback loops', 'Reinforcing change', 'Balancing loops', 'System delays', 'Leverage points'],
      flashcards: [
        { question: 'In your own words, what does systems thinking help you see that an event-by-event view can miss?', answer: 'It looks for the relationships, feedback loops, and structures that produce events over time, rather than treating each event as isolated.', type: 'Recall' },
        { question: 'What is the key difference between a reinforcing loop and a balancing loop?', answer: 'A reinforcing loop amplifies a change; a balancing loop counteracts a change and tends to move the system toward a target or stable state.', type: 'Connect' },
        { question: 'A team changes a process, sees no immediate improvement, and changes it again. Which system dynamic might explain the poor result?', answer: 'A delay between the intervention and its effect can make the change look ineffective too early, encouraging overcorrection before its impact is visible.', type: 'Explain' }
      ],
      application: 'A support team adds a self-serve guide. It sees little change in tickets after two days and plans to remove the guide. Using systems thinking, what would you ask or measure before deciding?',
      applicationAnswer: 'Check whether customers have discovered and used the guide, whether there is a delay before usage changes ticket volume, and whether the guide addresses the main causes of contact. Agree on a useful measure and observation window before removing it.',
      goal: 'Spot a useful intervention before changing a process.',
      createdAt: '2026-01-15T00:00:00.000Z',
      relationships: [
        { from: 'Feedback loops', to: 'Reinforcing change', label: 'can amplify change' },
        { from: 'Feedback loops', to: 'Balancing loops', label: 'can stabilize outcomes' },
        { from: 'System delays', to: 'Leverage points', label: 'can hide the effects of' }
      ],
      ratings: [],
      sample: true
    }],
    streak: 0,
    lastActive: ''
  };
  const stages = ['Discover', 'Connect', 'Understand', 'Explain', 'Apply', 'Retain', 'Improve'];
  const intervals = [0, 1, 3, 7, 14, 30];
  let state = null;
  let selectedId = '';
  let selectedStage = 0;
  let insightPath = '';
  let insightConcept = '';
  let insightAttempt = '';
  let documentLimits = { maxBytes: 4 * 1024 * 1024, pdfBytes: 30 * 1024 * 1024,
    pdfPages: 300, inlineChars: 12000 };
  let extractedImport = null;
  const originalSources = window.knowledgeSources;
  const utf8 = new TextEncoder();
  let localSaving = Promise.resolve();
  let documentGraphInstance = null;
  let voiceSession = null;
  const editorTime = new WeakMap();
  const languages = { en: { label: 'English', locale: 'en-IN' }, kn: { label: 'Kannada', locale: 'kn-IN' }, hi: { label: 'Hindi', locale: 'hi-IN' } };
  const levels = { beginner: 'Beginner', intermediate: 'Intermediate', expert: 'Expert' };
  const stageLocales = {
    en: {
      stages, recall: 'Recall', stage: 'Stage', of: 'of', goal: 'Your goal', source: 'Read the original source', excerpts: 'Original source excerpts',
      teach: 'Teach the idea in your own words. Explain how it works and give an example.',
      connect: 'Use the source to explain how two concepts relate.',
      due: 'prompts due. Start with the first prompt.', caughtUp: 'You are caught up. Review dates are listed under Improve.',
      unreviewed: 'Try this prompt to get a next step and review date.', review: 'Review', history: 'Previously saved feedback',
      reference: 'Reference answer', strength: 'Strength', gap: 'Gap', evidence: 'Original source evidence',
      next: 'Next step', self: 'Guided self-check', save: 'Save your confidence to schedule a review.',
      misconceptions: 'Misconceptions to revisit', claim: 'Your claim', correction: 'Correction',
      answer: 'Your answer', placeholder: 'Write your answer from memory', voicePlaceholder: 'Type your answer or edit the transcript here',
      read: 'Read explanation aloud', feedback: 'Read feedback aloud', insights: 'Open learning insights'
    },
    kn: {
      stages: ['ಅನ್ವೇಷಿಸಿ', 'ಸಂಪರ್ಕಿಸಿ', 'ಅರ್ಥಮಾಡಿಕೊಳ್ಳಿ', 'ವಿವರಿಸಿ', 'ಅನ್ವಯಿಸಿ', 'ನೆನಪಿಸಿಕೊಳ್ಳಿ', 'ಸುಧಾರಿಸಿ'],
      recall: 'ನೆನಪಿಸಿಕೊಳ್ಳಿ', stage: 'ಹಂತ', of: '/', goal: 'ನಿಮ್ಮ ಗುರಿ', source: 'ಮೂಲ ಪಠ್ಯವನ್ನು ಓದಿ', excerpts: 'ಮೂಲ ಪಠ್ಯದ ಆಯ್ದ ಭಾಗಗಳು',
      teach: 'ವಿಚಾರವನ್ನು ನಿಮ್ಮದೇ ಮಾತುಗಳಲ್ಲಿ ಕಲಿಸಿ. ಅದು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ ಎಂದು ವಿವರಿಸಿ ಮತ್ತು ಉದಾಹರಣೆ ಕೊಡಿ.',
      connect: 'ಮೂಲ ಪಠ್ಯವನ್ನು ಬಳಸಿ ಎರಡು ಪರಿಕಲ್ಪನೆಗಳ ಸಂಬಂಧವನ್ನು ವಿವರಿಸಿ.',
      due: 'ಪ್ರಶ್ನೆಗಳ ಮರುಅಭ್ಯಾಸ ಬಾಕಿಯಿದೆ. ಮೊದಲ ಪ್ರಶ್ನೆಯಿಂದ ಪ್ರಾರಂಭಿಸಿ.', caughtUp: 'ಮರುಅಭ್ಯಾಸ ಬಾಕಿಯಿಲ್ಲ. ಮರುಅಭ್ಯಾಸದ ದಿನಾಂಕಗಳನ್ನು ಸುಧಾರಣೆಯ ಹಂತದಲ್ಲಿ ನೋಡಿ.',
      unreviewed: 'ಮುಂದಿನ ಹೆಜ್ಜೆ ಮತ್ತು ಮರುಅಭ್ಯಾಸದ ದಿನಾಂಕಕ್ಕಾಗಿ ಈ ಪ್ರಶ್ನೆಗೆ ಉತ್ತರಿಸಿ.', review: 'ಮರುಅಭ್ಯಾಸ', history: 'ಈ ಹಿಂದೆ ಉಳಿಸಿದ ಪ್ರತಿಕ್ರಿಯೆ',
      reference: 'ಮಾದರಿ ಉತ್ತರ', strength: 'ಉತ್ತಮ ಅಂಶ', gap: 'ಸುಧಾರಿಸಬೇಕಾದ ಅಂಶ', evidence: 'ಮೂಲ ಪಠ್ಯದ ಸಾಕ್ಷ್ಯ',
      next: 'ಮುಂದಿನ ಹೆಜ್ಜೆ', self: 'ಸ್ವಯಂ ಪರಿಶೀಲನೆ', save: 'ಮರುಅಭ್ಯಾಸದ ದಿನಾಂಕ ನಿಗದಿಪಡಿಸಲು ನಿಮ್ಮ ವಿಶ್ವಾಸದ ಮಟ್ಟವನ್ನು ಉಳಿಸಿ.',
      misconceptions: 'ಸರಿಪಡಿಸಬೇಕಾದ ತಪ್ಪು ಕಲ್ಪನೆಗಳು', claim: 'ನಿಮ್ಮ ಹೇಳಿಕೆ', correction: 'ತಿದ್ದುಪಡಿ',
      answer: 'ನಿಮ್ಮ ಉತ್ತರ', placeholder: 'ನೆನಪಿನಿಂದ ಉತ್ತರವನ್ನು ಬರೆಯಿರಿ', voicePlaceholder: 'ಉತ್ತರವನ್ನು ಬರೆಯಿರಿ ಅಥವಾ ಧ್ವನಿ ಪಠ್ಯವನ್ನು ತಿದ್ದಿ',
      read: 'ವಿವರಣೆಯನ್ನು ಓದಿ ಕೇಳಿಸಿ', feedback: 'ಪ್ರತಿಕ್ರಿಯೆಯನ್ನು ಓದಿ ಕೇಳಿಸಿ', insights: 'ಕಲಿಕೆಯ ಒಳನೋಟಗಳನ್ನು ತೆರೆಯಿರಿ'
    },
    hi: {
      stages: ['खोजें', 'जोड़ें', 'समझें', 'समझाएँ', 'लागू करें', 'दोहराएँ', 'सुधारें'],
      recall: 'याद करें', stage: 'चरण', of: '/', goal: 'आपका लक्ष्य', source: 'मूल सामग्री पढ़ें', excerpts: 'मूल सामग्री के अंश',
      teach: 'विचार को अपने शब्दों में सिखाएँ। बताएँ कि वह कैसे काम करता है और एक उदाहरण दें।',
      connect: 'मूल सामग्री की मदद से दो अवधारणाओं का संबंध समझाएँ।',
      due: 'प्रश्नों का अभ्यास बाकी है। पहले प्रश्न से शुरू करें।', caughtUp: 'अभी कोई अभ्यास बाकी नहीं है। समीक्षा की तारीखें सुधार के चरण में देखें।',
      unreviewed: 'अगला कदम और समीक्षा की तारीख पाने के लिए इस प्रश्न का उत्तर दें।', review: 'समीक्षा', history: 'पहले से सहेजी गई प्रतिक्रिया',
      reference: 'संदर्भ उत्तर', strength: 'मज़बूत पक्ष', gap: 'सुधार की गुंजाइश', evidence: 'मूल सामग्री से प्रमाण',
      next: 'अगला कदम', self: 'स्वयं जाँच', save: 'समीक्षा तय करने के लिए अपना आत्मविश्वास स्तर सहेजें।',
      misconceptions: 'सुधारने योग्य गलत धारणाएँ', claim: 'आपका दावा', correction: 'सुधार',
      answer: 'आपका उत्तर', placeholder: 'याद करके अपना उत्तर लिखें', voicePlaceholder: 'उत्तर लिखें या ऑडियो से बने पाठ को संपादित करें',
      read: 'व्याख्या सुनें', feedback: 'प्रतिक्रिया सुनें', insights: 'सीखने की प्रगति देखें'
    }
  };
  const labelsFor = (language) => stageLocales[language] || stageLocales.en;
  const preferencesFor = (material) => ({ level: material.level || 'intermediate', language: material.language || 'en' });
  const assessedConcepts = (material) => material.assessmentConcepts || material.concepts || [];
  const assessedScore = (entry) => Number.isInteger(entry?.score) && entry.score >= 0 && entry.score <= 4;
  let sessionVersion = 0;
  const pending = new WeakMap();
  let cytoscapeInstance = null;
  let firebaseAuth = null;
  let firebaseDb = null;
  let authenticatedUid = null;
  let cloudLoading = false;
  let cloudReady = false;
  let toastTimer = null;
  let cloudSyncLabel = 'Local workspace';
  let aiStatusRequest = 0;
  const providerNames = { gemini: 'Gemini', groq: 'Groq' };
  const aiLabels = {
    checking: 'Checking AI connection',
    not_configured: 'AI provider not configured',
    credential_rejected: 'credential rejected',
    model_unavailable: 'model unavailable',
    quota_limited: 'quota reached',
    invalid_response: 'response could not be validated',
    request_rejected: 'request rejected',
    unavailable: 'unavailable'
  };

  async function refreshAiStatus() {
    const request = ++aiStatusRequest;
    const badge = $('#ai-status');
    let status;
    try {
      const response = await fetch('/api/ai/status', { cache: 'no-store', signal: AbortSignal.timeout(22000) });
      if (!response.ok) throw new Error('Status unavailable');
      status = await response.json();
    } catch {
      status = { state: 'unavailable' };
    }
    if (request !== aiStatusRequest) return;
    const provider = providerNames[status.provider] || 'AI';
    badge.textContent = status.state === 'connected' ? provider + ' connected' :
      status.state === 'not_configured' ? 'Guided mode: ' + aiLabels.not_configured :
      'Guided mode: ' + provider + ' ' + (aiLabels[status.state] || aiLabels.unavailable);
    badge.dataset.state = status.state;
    badge.title = [status.model, status.checkedAt && 'Checked ' + new Date(status.checkedAt).toLocaleTimeString()].filter(Boolean).join(' / ');
  }

  function reportAiResult(mode) {
    if (!providerNames[mode]) {
      void refreshAiStatus();
      return;
    }
    aiStatusRequest += 1;
    const badge = $('#ai-status');
    badge.textContent = providerNames[mode] + ' connected';
    badge.dataset.state = 'connected';
    badge.title = 'Validated learning response';
  }

  function setCloudSync(label) {
    cloudSyncLabel = label;
    $('#sync-label').textContent = label;
  }
  let saving = Promise.resolve();

  const escapeHtml = (value) => String(value == null ? '' : value)
    .replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));

  function showToast(message, isError) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.toggle('error-toast', Boolean(isError));
    toast.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3200);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const arcadeKinds = new Set(['quiz', 'rapid', 'match', 'flash']);

  function mergeArcadeHistory(first = [], second = []) {
    const records = [...(Array.isArray(first) ? first : []), ...(Array.isArray(second) ? second : [])]
      .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.pathId === 'string' &&
        arcadeKinds.has(entry.kind) && Number.isInteger(entry.correct) && entry.correct >= 0 &&
        entry.correct <= 5 && entry.xp === entry.correct * 10 && Number.isFinite(entry.at))
      .sort((a, b) => b.at - a.at);
    return [...new Map(records.reverse().map((entry) => [entry.id, entry])).values()].reverse().slice(0, 60);
  }

  function normalizeState(candidate) {
    if (!candidate || !Array.isArray(candidate.materials)) throw new Error('Saved workspace data is not valid.');
    const materials = candidate.materials.filter((material) =>
      material && typeof material.id === 'string' && typeof material.title === 'string'
      && typeof material.source === 'string' && Array.isArray(material.flashcards)
    );
    return {
      materials,
      arcadeHistory: mergeArcadeHistory(candidate.arcadeHistory),
      streak: Number.isInteger(candidate.streak) && candidate.streak >= 0 ? candidate.streak : 0,
      lastActive: typeof candidate.lastActive === 'string' ? candidate.lastActive : ''
    };
  }

  async function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      state = saved ? await originalSources.hydrate(normalizeState(JSON.parse(saved)), STORAGE_KEY) : clone(seed);
    } catch {
      state = clone(seed);
    }
    render();
  }

  function syncKey(uid) {
    return STORAGE_KEY + '-' + uid;
  }

  function materialTimestamp(material) {
    return Math.max(material.updatedAt || 0, Date.parse(material.createdAt) || 0,
      ...responses(material).flatMap((item) => (item.history || []).map((entry) => entry.at || 0)));
  }

  function mergeWorkspace(remote, local) {
    const materials = new Map(remote.materials.map((item) => [item.id, item]));
    for (const item of local.materials) {
      const existing = materials.get(item.id);
      if (!existing || materialTimestamp(item) > materialTimestamp(existing)) materials.set(item.id, item);
    }
    const recent = remote.lastActive > local.lastActive ? remote : local;
    return { materials: [...materials.values()].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)),
      arcadeHistory: mergeArcadeHistory(remote.arcadeHistory, local.arcadeHistory),
      lastActive: recent.lastActive, streak: remote.lastActive === local.lastActive ? Math.max(remote.streak, local.streak) : recent.streak };
  }

  function canEditWorkspace() {
    if (!cloudLoading) return true;
    showToast('Cloud progress is loading. Try again when the profile shows that sync is ready.', true);
    return false;
  }

  function saveState() {
    const snapshot = clone(state);
    const uid = authenticatedUid;
    const serialized = JSON.stringify(snapshot);
    const key = uid ? syncKey(uid) : STORAGE_KEY;
    const localTask = localSaving.then(async () => {
      const packed = await originalSources.packLocal(snapshot, key);
      localStorage.setItem(key, JSON.stringify(packed));
      if (uid) localStorage.setItem(key + '-pending', '1');
    }).catch(() => {
      showToast('Browser storage is full. Keep this tab open until changes sync.', true);
    });
    localSaving = localTask;
    if (!uid || !firebaseDb || !cloudReady) return localTask;
    setCloudSync('Syncing progress');
    saving = saving.then(async () => {
      await localTask;
      if (firebaseAuth.currentUser?.uid !== uid) return;
      const packed = await originalSources.packCloud(snapshot);
      const ref = firebaseDb.doc('users/' + uid + '/workspace/knowledge');
      const merged = await firebaseDb.runTransaction(async (transaction) => {
        const document = await transaction.get(ref);
        const data = document.exists ? mergeWorkspace(normalizeState(document.data()), packed) : packed;
        if (data.materials.length > 20 || utf8.encode(JSON.stringify(data)).length > 850000) {
          throw new Error('This workspace exceeds the cloud storage limit.');
        }
        transaction.set(ref, data);
        return data;
      });
      if (authenticatedUid !== uid || JSON.stringify(state) !== serialized) return;
      const hydrated = await originalSources.hydrate(merged, key);
      const local = await originalSources.packLocal(hydrated, key);
      if (authenticatedUid !== uid || JSON.stringify(state) !== serialized) return;
      try {
        localStorage.setItem(key, JSON.stringify(local));
        localStorage.removeItem(key + '-pending');
      } catch (error) {
        console.warn('Unable to update browser sync cache', error.name);
      }
      if (JSON.stringify(hydrated) !== serialized) {
        state = hydrated;
        render();
      }
      const localSource = merged.materials.some((material) => material.sourceStored && !material.sourceArchive);
      setCloudSync(localSource ? 'Progress synced; some sources on device' : 'Progress synced');
    }).catch((error) => {
      if (authenticatedUid !== uid) return;
      setCloudSync('Cloud sync failed; saved on this device');
      console.error('Unable to sync workspace.', error);
      showToast('Your latest progress is saved on this device. Reload to retry cloud sync.', true);
    });
    return saving;
  }

  function updateActiveDay() {
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    if (!state.lastActive) {
      state.streak = Math.max(1, state.streak || 0);
    } else if (state.lastActive !== today) {
      const previous = new Date(`${state.lastActive}T00:00:00`);
      const current = new Date(`${today}T00:00:00`);
      const difference = Math.round((current - previous) / 86400000);
      state.streak = difference === 1 ? state.streak + 1 : 1;
    }
    state.lastActive = today;
  }

  function responses(material) {
    return Object.values(material.reviews || {});
  }

  function scoreFor(material) {
    const values = responses(material).map((item) => item.score ?? item.lastRubricScore).filter(Number.isFinite);
    return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
  }

  function prompts(material) {
    const cards = material.flashcards.map((card, index) => ({ ...card, key: card.slotKey || String(index) }));
    if (!cards.some((card) => card.type === 'Explain')) {
      cards.push({ key: 'teach', type: 'Explain', question: 'Teach the core idea to a new teammate. Use plain language and give an example.', answer: material.summary || material.source.slice(0, 600) });
    }
    cards.push({ key: 'apply', type: 'Apply', question: material.application || 'Where could you use this idea? Describe your action and how you would measure the result.', answer: material.applicationAnswer || material.source.slice(0, 600) });
    return cards;
  }

  function isDue(material, card) {
    return (material.reviews?.[card.key]?.due || 0) <= Date.now();
  }

  function allConcepts() {
    const seen = new Set();
    return state.materials.flatMap((material) => (material.concepts || []).map((name) => ({
      name, materialId: material.id, score: (material.conceptInsights?.find((item) => item.concept === name)?.score ?? -1) * 25
    }))).filter((concept) => {
      const key = concept.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function render() {
    $('#today-label').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());
    $('#library-count').textContent = String(state.materials.length);
    $('#streak-count').textContent = String(state.streak);
    const scores = state.materials.map(scoreFor).filter(Number.isFinite);
    const score = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : null;
    $('#understanding-score').textContent = score ?? '\u2014';
    $('#mastery-stat').style.setProperty('--mastery', (score ?? 0) + '%');
    const learner = firebaseAuth?.currentUser;
    const name = learner?.displayName || learner?.email?.split('@')[0];
    $('#welcome-greeting').textContent = name ? 'Welcome back, ' + name : 'Welcome to Knowledge DNA';
    $('.avatar').textContent = name ? name.slice(0, 1).toUpperCase() : 'K';
    $('#understanding-caption').textContent = score === null ? 'Complete a scored explanation or application' : 'Average of your latest scored responses';
    $('#concept-count').textContent = String(allConcepts().length);
    $('#review-count').textContent = String(state.materials.reduce((sum, material) =>
      sum + prompts(material).filter((card) => isDue(material, card)).length, 0));
    $('#knowledge-list').innerHTML = state.materials.slice(0, 3).map((material) => materialCard(material)).join('');
    $('#empty-state').style.display = state.materials.length ? 'none' : 'flex';
    $('#library-list').innerHTML = state.materials.map((material) => materialCard(material)).join('');
    $('#library-empty').style.display = state.materials.length ? 'none' : 'flex';
    $('#profile-label').textContent = firebaseAuth && firebaseAuth.currentUser ? firebaseAuth.currentUser.email : 'Knowledge learner';
    $('#sync-label').textContent = cloudSyncLabel;
    renderGraph();
    renderPractice();
    renderInsights();
    if ($('#arcade-view').classList.contains('active-view')) arcade.refresh();
    if ($('#copilot-view').classList.contains('active-view')) copilot.refresh();
  }

  function materialCard(material) {
    const concepts = (material.concepts || []).slice(0, 4)
      .map((concept) => `<span class="concept-chip">${escapeHtml(concept)}</span>`).join('');
    const progress = Math.min(100, Math.round(100 * responses(material).length / prompts(material).length));
    const measured = scoreFor(material);
    const score = measured === null ? 'Ready to practice' : measured + '% mastery';
    return `<article class="knowledge-card">
      <div class="knowledge-card-top"><div class="knowledge-type"><span class="type-icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#icon-spark"></use></svg></span>${escapeHtml(material.sourceType || 'Learning path')}</div><span class="status-pill">${measured === null ? '' : '<i class="mini-ring" aria-hidden="true" style="--mastery:' + measured + '%"></i>'}${escapeHtml(score)}</span></div>
      <h3 class="knowledge-title">${escapeHtml(material.title)}</h3>
      <p class="knowledge-summary">${escapeHtml(material.summary || material.source.slice(0, 180))}</p>
      <div class="concept-chips">${concepts}</div>
      <div class="knowledge-card-footer"><div class="card-progress"><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>${progress}% practiced</div>
        <div class="card-actions"><button class="small-action" data-action="map" data-id="${escapeHtml(material.id)}">Explore</button><button class="small-action primary-action" data-action="practice" data-id="${escapeHtml(material.id)}">Practice</button></div>
      </div>
    </article>`;
  }

  function renderGraph(container = $('#knowledge-graph'), material = null) {
    if (!window.cytoscape) {
      container.innerHTML = '<div class="graph-fallback">Connect concepts as you learn.</div>';
      return;
    }
    const concepts = material ? material.concepts.map((name) => ({
      name, score: (material.conceptInsights?.find((item) => item.concept === name)?.score ?? -1) * 25
    })) : allConcepts().slice(0, 18);
    const nodes = concepts.map((concept, index) => ({
      position: {
        x: Math.floor(index / 2) * 83 + (index % 2) * 20,
        y: 98 + (index % 2 ? -1 : 1) * Math.cos(Math.floor(index / 2) * 0.78) * 69
      },
      data: { id: `c${index}`, label: concept.name, score: concept.score }
    }));
    const edges = [];
    for (const entry of material ? [material] : state.materials) {
      for (const link of entry.relationships || []) {
        const from = concepts.findIndex((concept) => concept.name.toLowerCase() === link.from.toLowerCase());
        const to = concepts.findIndex((concept) => concept.name.toLowerCase() === link.to.toLowerCase());
        if (from !== -1 && to !== -1 && from !== to) {
          edges.push({ data: { id: 'e' + edges.length, source: 'c' + from, target: 'c' + to, label: link.label } });
        }
      }
    }
    if (material) documentGraphInstance?.destroy();
    else cytoscapeInstance?.destroy();
    container.innerHTML = '';
    const graph = window.cytoscape({
      container,
      elements: nodes.concat(edges),
      layout: { name: material && concepts.length > 24 ? 'grid' : 'preset', fit: true, padding: 34 },
      minZoom: 0.3,
      maxZoom: 2,
      style: [
        { selector: 'node', style: {
          'background-color': (element) => {
            const score = element.data('score');
            return score < 0 ? '#aa9b8a' : score >= 75 ? '#718b73' : score >= 50 ? '#d4ad64' : '#c77e72';
          },
          label: 'data(label)', color: '#493c31', 'font-family': 'DM Sans, sans-serif',
          'font-size': 10, 'text-wrap': 'wrap', 'text-max-width': 76, 'text-valign': 'top',
          'text-margin-y': -8, width: 12, height: 12, 'border-width': 3, 'border-color': '#fffaf2', 'border-opacity': 0.95
        } },
        { selector: 'edge', style: { width: 2, 'line-color': '#ad987f', 'curve-style': 'bezier', opacity: 0.8 } },
        { selector: ':selected', style: { 'overlay-color': '#718b73', 'overlay-opacity': 0.18 } }
      ]
    });
    if (material) documentGraphInstance = graph;
    else cytoscapeInstance = graph;
    graph.on('tap', 'node, edge', (event) => showToast(event.target.data('label'), false));
    requestAnimationFrame(() => {
      if (!graph.destroyed() && container.clientWidth) { graph.resize(); graph.fit(undefined, 30); }
    });

  }

  function renderPractice() {
    stopVoice();
    documentGraphInstance?.destroy();
    documentGraphInstance = null;
    const container = $('#practice-content');
    const material = getMaterial(selectedId) || state.materials[0];
    if (!material) {
      container.innerHTML = '<button class="button button-dark" data-action="add">Add knowledge</button>';
      return;
    }
    selectedId = material.id;
    const cards = prompts(material);
    const current = stages[selectedStage];
    const { level, language } = preferencesFor(material);
    const copy = labelsFor(language);
    const languageNote = language === 'en' ? '' : material.contentLanguage !== language
      ? '<p class="language-note">Use Update path to regenerate previously saved content in ' + languages[language].label + '.</p>'
      : '<p class="language-note">AI learning content in ' + languages[language].label + '. Source excerpts remain in their original wording.</p>';
    const reviewCards = cards.filter((card) => isDue(material, card))
      .sort((a, b) => (material.reviews?.[a.key]?.score ?? 50) - (material.reviews?.[b.key]?.score ?? 50));
    const linkList = (material.relationships || []).map((link) =>
      '<li>' + escapeHtml(link.from + ' · ' + link.label + ' · ' + link.to) + '</li>').join('');
    const stagesHtml = stages.map((stage, index) => '<button class="journey-step small-action ' + (index === selectedStage ? 'primary-action' : '') +
      '" type="button" data-action="stage" data-index="' + index + '" aria-pressed="' + (index === selectedStage) + '"><span class="journey-index" aria-hidden="true">' + (index + 1) + '</span><span>' + copy.stages[index] + '</span></button>').join('');
    const options = state.materials.map((item) => '<option value="' + escapeHtml(item.id) + '"' + (item.id === selectedId ? ' selected' : '') + '>' + escapeHtml(item.title) + '</option>').join('');
    const practice = {
      Connect: cards.filter((card) => card.type === 'Connect'),
      Understand: cards.filter((card) => card.type === 'Recall'),
      Explain: cards.filter((card) => card.type === 'Explain'),
      Apply: cards.filter((card) => card.type === 'Apply'),
      Retain: reviewCards
    }[current] || [];
    let detail = '';
    if (current === 'Understand' && !practice.length) detail = '<p>' + escapeHtml(material.summary || material.source.slice(0, 500)) + '</p>';
    if (current === 'Explain') detail = '<p>' + copy.teach + '</p>';
    if (current === 'Discover') {
      detail = '<p>' + escapeHtml(material.summary || material.source.slice(0, 500)) + '</p>' +
        '<button type="button" class="small-action" data-action="read-summary">' + copy.read + '</button>' +
        (material.goal ? '<p><strong>' + copy.goal + '</strong> ' + escapeHtml(material.goal) + '</p>' : '') +
        (material.sourceUnavailable ? '<p class="language-note">The full source is available on the device where it was uploaded. Saved excerpts and reviews are still available here.</p>' :
          '<details><summary>' + copy.source + '</summary><p class="source-reading">' + escapeHtml(material.source) + '</p></details>');
    }
    if (current === 'Discover' && material.importDetails?.warnings?.length) {
      detail += '<details><summary>Scan warnings</summary><ul>' + material.importDetails.warnings.map((warning) =>
        '<li>' + escapeHtml(warning) + '</li>').join('') + '</ul></details>';
    }
    if (current === 'Discover' && material.sourceQuotes?.length) {
      detail += '<h3>' + copy.excerpts + '</h3>' + material.sourceQuotes.map((quote) =>
        '<blockquote>' + escapeHtml(quote) + '</blockquote>').join('');
    }
    if (current === 'Connect') {
      detail = '<p>' + escapeHtml((material.concepts || []).join(' · ')) + '</p>' +
        (linkList ? '<ul>' + linkList + '</ul>' : '<p>' + copy.connect + '</p>');
    }
    if (current === 'Connect' && material.document) {
      detail += '<div id="document-graph" class="knowledge-graph" role="img" aria-label="Unified document knowledge graph"></div>' +
        '<details><summary>Concepts and source references</summary>' + (material.conceptReferences || []).map((item) =>
          '<details><summary>' + escapeHtml(item.name) + ' (' + item.references.length + ')</summary>' +
          item.references.map((ref) => '<blockquote>Section ' + ref.section +
            (ref.firstPage ? ' (page ' + ref.firstPage + (ref.lastPage > ref.firstPage ? '–' + ref.lastPage : '') + ')' : '') +
            ': ' + escapeHtml(ref.quote) + '</blockquote>').join('') + '</details>'
        ).join('') + '</details>';
    }
    if (current === 'Retain') detail = '<p>' + (reviewCards.length ? reviewCards.length + ' ' + copy.due : copy.caughtUp) + '</p>';
    if (current === 'Improve') {
      detail = '<button class="small-action" data-action="open-insights">' + copy.insights + '</button>' + cards.map((card) => {
        const item = material.reviews?.[card.key];
        if (!item) return '<section class="practice-item"><h3>' + escapeHtml(card.question) + '</h3><p>' + copy.unreviewed + '</p></section>';
        const date = new Intl.DateTimeFormat(languages[language].locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.due));
        const originalLanguage = item.contentLanguage || item.history?.at(-1)?.language || 'en';
        const feedback = '<p>' + escapeHtml(item.nextStep) + '</p>' + misconceptionMarkup(item.misconceptions, labelsFor(originalLanguage));
        const displayedFeedback = originalLanguage === language ? feedback :
          '<details><summary>' + copy.history + '</summary>' + feedback + '</details>';
        return '<section class="practice-item"><h3>' + escapeHtml(card.question) + '</h3><p>' + copy.review + ' ' +
          escapeHtml(date) + '</p>' + displayedFeedback + '<p>' +
          escapeHtml(item.history.map((entry) => Number.isFinite(entry.score) ? entry.score + '%' : copy.self).join(' / ')) + '</p></section>';
      }).join('');
    }
    container.innerHTML = '<section class="practice-welcome"><div class="practice-settings"><label for="path-select">Learning path</label><select id="path-select" class="text-input">' + options +
      '</select>' + pathPreferences(level, language) + languageNote + '</div><nav class="cycle-nav" aria-label="Learning journey">' + stagesHtml + '</nav>' +
      '<div class="stage-copy" lang="' + language + '"><div class="eyebrow">' + copy.stage + ' ' + (selectedStage + 1) + ' ' + copy.of + ' ' + stages.length + '</div><h2>' + copy.stages[selectedStage] + '</h2>' +
      detail + '</div></section>' + practice.map((card) => practiceCard(card, language)).join('');
    const documentGraph = $('#document-graph');
    if (documentGraph) renderGraph(documentGraph, material);
  }

  function misconceptionMarkup(misconceptions, copy = stageLocales.en) {
    if (!misconceptions?.length) return '';
    return '<div class="misconceptions"><strong>' + copy.misconceptions + '</strong>' +
      misconceptions.map((item) => '<p><strong>' + copy.claim + '</strong> ' + escapeHtml(item.claim) +
        '</p><p><strong>' + copy.correction + '</strong> ' + escapeHtml(item.correction) +
        '</p><blockquote>' + escapeHtml(item.evidence) + '</blockquote>').join('') + '</div>';
  }

  function preferenceOptions(values, current) {
    return Object.entries(values).map(([value, label]) => '<option value="' + value + '"' +
      (value === current ? ' selected' : '') + '>' + escapeHtml(label.label || label) + '</option>').join('');
  }

  function pathPreferences(level, language) {
    return '<form id="path-preferences" class="learning-preferences"><label>Learning level<select name="level" class="text-input">' +
      preferenceOptions(levels, level) + '</select></label><label>Learning language<select name="language" class="text-input">' +
      preferenceOptions(languages, language) + '</select></label><button type="submit" class="small-action">Update path</button>' +
      '<span class="language-note" role="status"></span></form>';
  }

  function practiceCard(card, language) {
    const copy = labelsFor(language);
    const voice = ['Explain', 'Apply'].includes(card.type)
      ? '<button class="small-action" type="button" data-action="mic" aria-pressed="false">Start microphone</button><button class="small-action" type="button" data-action="upload-audio">Upload audio</button><input class="audio-input" type="file" accept="audio/*,.webm,.mp4,.m4a,.mpga" hidden><span class="voice-status" role="status"></span>'
      : '';
    const voiceEnabled = Boolean(voice);
    return '<article class="practice-item"><div class="practice-item-head">' + (card.type === 'Recall' ? copy.recall : copy.stages[stages.indexOf(card.type)] || copy.recall) + '</div><h3 lang="' + language + '">' + escapeHtml(card.question) + '</h3>' +
      '<div class="answer-composer">' + (voiceEnabled ? '<div class="voice-toolbar">' + voice + '</div>' : '') +
      '<label class="answer-label">' + copy.answer + '<textarea class="answer-input" lang="' + language +
      '" maxlength="2000" placeholder="' + (voiceEnabled ? copy.voicePlaceholder : copy.placeholder) +
      '"></textarea></label></div><div class="reveal-row"><button class="small-action primary-action" data-action="assess" data-index="' + escapeHtml(card.key) +
      '">Check my answer</button></div><div class="answer-slot" aria-live="polite"></div></article>';
  }

  const arcade = window.createKnowledgeArcade({
    root: $('#arcade-content'), escapeHtml,
    getContext: () => ({ materials: state?.materials || [], selectedId, history: state?.arcadeHistory || [],
      owner: authenticatedUid, preferences: preferencesFor, add: openAddDialog }),
    save(owner, record) {
      if (owner !== authenticatedUid || !canEditWorkspace()) return false;
      state.arcadeHistory = mergeArcadeHistory(state.arcadeHistory, [record]);
      void saveState();
      return true;
    }
  });

  const copilot = window.createDnaCopilot({
    root: $('#copilot-view'),
    context: () => ({ materials: state?.materials || [], selectedId, preferences: preferencesFor })
  });

  function switchView(name) {
    if (name === 'copilot') copilot.refresh();
    if (name === 'arcade') arcade.open();
    else arcade.leave();
    if (name !== 'practice') stopVoice();
    document.querySelectorAll('.view').forEach((view) => view.classList.toggle('active-view', view.id === `${name}-view`));
    document.querySelectorAll('.nav-item').forEach((item) => {
      const active = item.dataset.view === name;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    if (name === 'practice' && documentGraphInstance) requestAnimationFrame(() => { documentGraphInstance?.resize(); documentGraphInstance?.fit(); });
    if (name === 'home') requestAnimationFrame(() => { cytoscapeInstance?.resize(); cytoscapeInstance?.fit(undefined, 28); });
    const labels = { home: 'Overview', library: 'My knowledge', practice: 'Practice room', insights: 'Learning insights', arcade: 'Knowledge Arcade', copilot: 'DNA Copilot' };
    $('#breadcrumb-current').textContent = labels[name] || labels.home;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openAddDialog() {
    $('#form-error').textContent = '';
    $('#add-dialog').showModal();
  }

  function wordsFromText(text) {
    const ignored = new Set(['that', 'this', 'with', 'from', 'have', 'your', 'they', 'their', 'will', 'what', 'when', 'where', 'which', 'there', 'about', 'into', 'than', 'then', 'them', 'also', 'more', 'most', 'such', 'each', 'because', 'these', 'those', 'while', 'after', 'before', 'between', 'through', 'using', 'used', 'over', 'under', 'only', 'very', 'some', 'many', 'must', 'should', 'would', 'could', 'does', 'been', 'being', 'other', 'same', 'make', 'made', 'people', 'system', 'systems']);
    return (text.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []).filter((word) => !ignored.has(word));
  }

  function makeFallbackLearningPath(title, source, goal) {
    const sentences = source.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]?/g) || [source];
    const summary = sentences.slice(0, 2).join(' ').trim().slice(0, 320);
    const frequencies = new Map();
    wordsFromText(source).forEach((word) => frequencies.set(word, (frequencies.get(word) || 0) + 1));
    const concepts = Array.from(frequencies.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([word]) =>
      word.charAt(0).toUpperCase() + word.slice(1));
    if (!concepts.length) concepts.push(title);
    const core = sentences[0].trim();
    return {
      title,
      summary: summary || `A focused learning path for ${title}.`,
      concepts,
      flashcards: [
        { question: `In your own words, what is the central idea in “${title}”?`, answer: core, type: 'Recall' },
        { question: `Which ideas in this material connect to ${concepts.slice(0, 2).join(' and ') || title}, and how?`, answer: `Use the material to connect ${concepts.slice(0, 2).join(' and ')}. The important part is explaining the relationship in your own words.`, type: 'Connect' },
        { question: `How would you explain the core idea to a new teammate using one concrete example from “${title}”?`, answer: `Start from the core idea: ${core} Then name a specific situation, the action you would take, and what outcome you would look for.`, type: 'Explain' }
      ],
      application: `Imagine you need to explain “${title}” to a teammate facing a real decision. What would you recommend, and which idea from the material supports it?`,
      applicationAnswer: `Anchor your recommendation in the material: ${core} Name the situation, the action you recommend, and how you would know whether it helped.`,
      goal
    };
  }

  function validateSourceSize(source) {
    if (utf8.encode(source).length > documentLimits.maxBytes) {
      throw new Error('Source text exceeds the ' + documentLimits.maxBytes.toLocaleString() + ' UTF-8 byte limit. Split the document and try again.');
    }
  }

  async function processDocument(payload, onProgress) {
    const response = await fetch('/api/documents', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload) });
    const job = await response.json().catch(() => ({}));
    if (!response.ok || !job.id) throw new Error(job.error || 'Could not start document processing.');
    return waitForDocumentJob('/api/documents', job.id, onProgress, 120);
  }

  async function waitForDocumentJob(route, id, onProgress, minutes) {
    let failures = 0;
    const deadline = Date.now() + minutes * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      let status;
      try {
        status = await fetch(route + '/' + encodeURIComponent(id), { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      } catch {
        if (++failures > 5) throw new Error('Could not reconnect to the processing job. The original source is still available.');
        continue;
      }
      const data = await status.json().catch(() => ({}));
      if (status.status === 429 || status.status >= 500) {
        if (++failures > 5) throw new Error(data.error || 'Unable to retrieve document progress.');
        continue;
      }
      if (!status.ok) throw new Error(data.error || 'The processing job is unavailable.');
      failures = 0;
      onProgress?.(data.message, data.page || data.completed, data.total);
      if (data.state === 'failed') throw new Error(data.message);
      if (data.state === 'complete') return data.result;
    }
    throw new Error('Document processing exceeded the waiting limit. The original source is still available.');
  }

  async function generateLearningPath(title, source, goal, preferences, onProgress, pageCount) {
    validateSourceSize(source);
    const payload = { title, source, goal, ...preferences, ...(pageCount ? { pageCount } : {}) };
    if ((pageCount && documentLimits.groqAvailable !== false) || source.length > documentLimits.inlineChars || utf8.encode(source).length > documentLimits.inlineChars) {
      onProgress?.('Preparing document sections.');
      return processDocument(payload, onProgress);
    }
    try {
      const response = await fetch('/api/learn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Could not build a learning path.');
      return body;
    } catch (error) {
      if (error instanceof TypeError && preferences.language === 'en') return makeFallbackLearningPath(title, source, goal);
      throw error;
    }
  }

  function assessmentContext(material, card, answer) {
    const candidates = (material.conceptReferences || []).flatMap((item) =>
      item.references.map((ref) => ({ ...ref, concept: item.name })));
    if (!material.document || !candidates.length) return { source: material.source, concepts: assessedConcepts(material).slice(0, 8) };
    const words = (value) => new Set(value.toLowerCase().match(/[\\p{L}\\p{M}\\p{N}]{3,}/gu) || []);
    const query = words(card.question + ' ' + card.answer + ' ' + answer);
    candidates.forEach((item) => {
      item.relevance = [...words(item.concept + ' ' + item.quote)].filter((word) => query.has(word)).length;
    });
    candidates.sort((a, b) => b.relevance - a.relevance);
    const concepts = [...new Set(candidates.map((item) => item.concept))].slice(0, 8);
    const sections = [];
    const seen = new Set();
    const budget = 12000;
    let used = 0;
    for (const ref of candidates) {
      if (seen.has(ref.section)) continue;
      const part = material.source ? material.source.slice(ref.start, ref.end) : ref.quote;
      if (!part || used + part.length > budget) continue;
      seen.add(ref.section);
      sections.push(part);
      used += part.length + 2;
      if (sections.length === 4) break;
    }
    const source = sections.join('\
\
');
    return { source: source.length >= 30 ? source : (material.sourceQuotes || []).join('\
'), concepts };
  }

  function validateLearningPath(path, title, source, goal, preferences) {
    if (!path || !Array.isArray(path.concepts) || !Array.isArray(path.flashcards) || path.flashcards.length < 2) {
      throw new Error('The learning path response was incomplete. Please try again.');
    }
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : `path-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title: String(path.title || title).slice(0, 100),
      sourceType: 'Your material',
      source,
      summary: String(path.summary || '').slice(0, 600),
      concepts: path.concepts.map((concept) => String(concept).slice(0, 70)),
      flashcards: path.flashcards.slice(0, 6).map((card) => ({
        question: String(card.question || '').slice(0, 300),
        answer: String(card.answer || '').slice(0, 900),
        type: String(card.type || 'Recall').slice(0, 25)
      })).filter((card) => card.question && card.answer),
      application: String(path.application || '').slice(0, 600),
      applicationAnswer: String(path.applicationAnswer || '').slice(0, 900),
      relationships: path.relationships || [],
      ...(path.document ? { document: path.document, conceptReferences: path.conceptReferences || [] } : {}),
      sourceQuotes: path.sourceQuotes || [],
      mode: path.mode || 'local',
      contentLanguage: path.contentLanguage || 'en',
      goal,
      ...preferences,
      createdAt: new Date().toISOString(),
      completed: 0,
      understanding: 0,
      ratings: [],
      feedback: {}
    };
  }

  async function handleKnowledgeSubmit(event) {
    event.preventDefault();
    if (!canEditWorkspace()) return;
    const form = event.currentTarget;
    const title = $('#knowledge-title').value.trim();
    const source = $('#knowledge-source').value;
    const goal = $('#learning-goal').value.trim();
    const preferences = { level: $('#learning-level').value, language: $('#learning-language').value };
    const error = $('#form-error');
    const progress = $('#document-progress');
    progress.textContent = '';
    const button = $('#generate-button');
    error.textContent = '';
    if (source.trim().length < 30) {
      error.textContent = 'Add at least 30 characters so there is enough context to build a learning path.';
      return;
    }
    button.disabled = true;
    button.textContent = 'Building your learning path…';
    try {
      const version = sessionVersion;
      const importData = extractedImport && source.split(String.fromCharCode(12)).length === extractedImport.pages ? extractedImport : null;
      const path = await generateLearningPath(title, source, goal, preferences,
        (message) => { progress.textContent = message; }, importData?.pages);
      reportAiResult(path.mode);
      if (version !== sessionVersion) throw new Error('The active account changed. Submit the material again.');
      const material = validateLearningPath(path, title, source, goal, preferences);
      if (importData) material.importDetails = importData;
      if (!material.flashcards.length) throw new Error('No usable practice prompts were generated. Please try different source material.');
      await originalSources.remember(authenticatedUid ? syncKey(authenticatedUid) : STORAGE_KEY, material);
      if (version !== sessionVersion) throw new Error('The active account changed. Submit the material again.');
      state.materials.unshift(material);
      insightPath = material.id;
      insightConcept = '';
      insightAttempt = '';
      selectedId = material.id;
      selectedStage = 0;
      updateActiveDay();
      void saveState();
      render();
      form.reset();
      extractedImport = null;
      progress.textContent = '';
      $('#file-name').textContent = 'Supports scanned pages and images';
      $('#add-dialog').close();
      switchView('practice');
      showToast((providerNames[material.mode] || 'Guided') + ' learning path ready.', false);
    } catch (submitError) {
      console.error('Could not create learning path.', submitError);
      error.textContent = submitError.message || 'Could not create the learning path. Please try again.';
    } finally {
      button.disabled = false;
      button.textContent = 'Build my learning path';
    }
  }

  async function extractPdf(file) {
    if (file.size > documentLimits.pdfBytes) throw new Error('Document exceeds the ' + documentLimits.pdfBytes / (1024 * 1024) + ' MB limit.');
    const progress = $('#document-progress');
    const form = new FormData();
    const language = $('#ocr-language').value || $('#learning-language').value;
    form.append('pdf', file);
    form.append('language', language);
    progress.textContent = 'Uploading document…';
    const response = await fetch('/api/pdf/jobs', { method: 'POST', body: form, signal: AbortSignal.timeout(90000) });
    const job = await response.json().catch(() => ({}));
    if (!response.ok || !job.id) throw new Error(job.error || 'Could not start document extraction.');
    const result = await waitForDocumentJob('/api/pdf/jobs', job.id, (message) => { progress.textContent = message; }, 16);
    $('#knowledge-source').value = result.source;
    if (!$('#knowledge-title').value.trim()) $('#knowledge-title').value = file.name.replace(/\.[^.]+$/u, '').slice(0, 100);
    extractedImport = { pages: result.pages, ocrPages: result.ocrPages, unreadablePages: result.unreadablePages, warnings: result.warnings };
    const recap = 'Read ' + result.pages + ' page' + (result.pages === 1 ? '' : 's') + ' · OCR on ' + result.ocrPages + '.';
    $('#file-name').textContent = file.name + ' · text extracted';
    progress.textContent = recap + (result.warnings.length ? ' ' + result.warnings.join(' ') : ' Review the extracted text before continuing.');
    showToast(result.warnings.length ? 'Extraction completed with pages to review.' : 'Text extracted. Ready to build your learning path.', false);
  }

  function getMaterial(id) {
    return state.materials.find((material) => material.id === id);
  }

  async function handlePracticeAction(button) {
    const { action, id, index } = button.dataset;
    if (action === 'add') return openAddDialog();
    if (action === 'print-report') return window.print();
    if (action === 'open-insights') {
      insightPath = selectedId;
      renderInsights();
      return switchView('insights');
    }
    if (action === 'insight-concept' || action === 'insight-attempt') {
      if (action === 'insight-concept') insightConcept = index;
      else insightAttempt = index;
      renderInsights();
      $('[data-action="' + action + '"][aria-pressed="true"]')?.focus();
      return;
    }
    if (action === 'practice' || action === 'map') {
      selectedId = id;
      selectedStage = action === 'map' ? 1 : 0;
      renderPractice();
      return switchView('practice');
    }
    if (action === 'stage') {
      selectedStage = Number(index);
      return renderPractice();
    }
    const material = getMaterial(selectedId);
    if (!material) return;
    const prefs = preferencesFor(material);
    if (action === 'read-summary') return readAloud(material.summary || material.source.slice(0, 500), prefs.language);
    if (action === 'mic') return startVoice(button, prefs.language);
    if (action === 'upload-audio') {
      if (voiceSession) return showToast('Finish the current recording or transcription first.', true);
      const article = button.closest('.practice-item');
      if ($('.answer-input', article).readOnly) return showToast('Reopen this stage before uploading another answer.', true);
      return $('.audio-input', article).click();
    }
    if (action === 'read-reference') return readAloud($('.answer-panel', button.closest('.practice-item'))?.querySelector('[data-reference]')?.textContent, prefs.language);
    if (action === 'read-feedback') {
      const feedback = pending.get(button.closest('.practice-item'));
      return readAloud(feedback?.feedbackSpeech || feedback?.nextStep, feedback?.contentLanguage || prefs.language);
    }
    const card = prompts(material).find((item) => item.key === index);
    if (!card) return;
    const article = button.closest('.practice-item');
    const slot = $('.answer-slot', article);
    const editor = $('.answer-input', article);
    if (action === 'assess') {
      const copy = labelsFor(prefs.language);
      if (!canEditWorkspace()) return;
      if (voiceSession) return showToast('Finish recording or transcription before checking your answer.', true);
      const answer = editor.value.trim();
      if (!answer) {
        slot.textContent = 'Write an answer before checking the reference.';
        return editor.focus();
      }
      pending.delete(article);
      const durationMs = pauseEditor(editor);
      button.disabled = true;
      editor.readOnly = true;
      button.dataset.loading = 'true';
      slot.textContent = 'Checking your response…';
      const version = sessionVersion;
      const context = assessmentContext(material, card, answer);
      let result;
      try {
        const response = await fetch('/api/assess', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: card.question, reference: card.answer, source: context.source, answer,
            stage: ['Connect', 'Explain', 'Apply'].includes(card.type) ? card.type : 'Recall', goal: material.goal || '',
            ...prefs, concepts: context.concepts, previousClaims: unresolvedClaims(material).slice(0, 4) })
        });
        result = await response.json();
        if (!response.ok) throw new Error(result.error);
        reportAiResult(result.mode);
        delete button.dataset.loading;
      } catch (error) {
        delete button.dataset.loading;
        slot.textContent = error.message || 'Unable to check the response.';
        button.disabled = false;
        editor.readOnly = false;
        return;
      }
      if (version !== sessionVersion || !article.isConnected) return;
      const provider = providerNames[result.mode];
      const score = provider && Number.isInteger(result.accuracy) && result.accuracy >= 0 && result.accuracy <= 4 &&
        Number.isInteger(result.reasoning) && result.reasoning >= 0 && result.reasoning <= 4
        ? Math.round(100 * (result.accuracy + result.reasoning) / 8) : null;
      pending.set(article, { score, provider: provider || null, nextStep: result.nextStep,
        contentLanguage: result.contentLanguage || prefs.language, sourceEvidence: result.sourceEvidence || '', misconceptions: result.misconceptions || [],
        strength: result.strength || '', gap: result.gap || '', durationMs,
        conceptResults: result.conceptResults || [], resolvedClaims: result.resolvedClaims || [],
        feedbackSpeech: [result.strength, result.gap, result.nextStep].filter(Boolean).join(' ') });
      slot.innerHTML = '<div class="answer-panel" lang="' + prefs.language + '"><strong>' + copy.reference + '</strong><p data-reference>' + escapeHtml(card.answer) + '</p>' +
        (score === null ? '<strong>' + copy.self + '</strong><p>' + copy.save + '</p>' :
          '<strong>' + provider + ' rubric &middot; ' + score + '%</strong><p>Accuracy ' + result.accuracy +
          '/4 &middot; Reasoning ' + result.reasoning + '/4</p><p><strong>' + copy.strength + '</strong> ' + escapeHtml(result.strength) +
          '</p><p><strong>' + copy.gap + '</strong> ' + escapeHtml(result.gap) + '</p><p><strong>' + copy.evidence + '</strong> ' +
          escapeHtml(result.sourceEvidence) + '</p>' + misconceptionMarkup(result.misconceptions, copy)) +
        '<p><strong>' + copy.next + '</strong> ' + escapeHtml(result.nextStep) + '</p><div class="rating-row">' +
        '<button class="small-action" data-action="read-reference">' + copy.read + '</button>' +
        '<button class="small-action" data-action="read-feedback">' + copy.feedback + '</button></div></div><div class="rating-row" aria-label="Save review and confidence">' +
        ['Needs work', 'Partly there', 'I can explain it'].map((label, rating) =>
          '<button class="rating-button" data-action="rate" data-index="' + index + '" data-rating="' + rating + '">' + label + '</button>').join('') + '</div>';
      if (score === null) {
        button.disabled = false;
        button.textContent = 'Retry AI assessment';
        editor.readOnly = false;
      }
    }
    if (action === 'rate') {
      if (!canEditWorkspace()) return;
      const result = pending.get(article);
      if (!result) return;
      pending.delete(article);
      material.reviews ||= {};
      const previous = material.reviews[index];
      const selfRating = Number(button.dataset.rating);
      const level = result.score === null ? selfRating : result.score >= 75 ? 2 : result.score >= 50 ? 1 : 0;
      const step = level === 0 ? 0 : level === 1 ? 1 : Math.min(intervals.length - 1, (previous?.step || 0) + 1);
      const now = Date.now();
      material.updatedAt = now;
      const due = now + (intervals[step] ? intervals[step] * 86400000 : 600000);
      const entry = {
        at: now, score: result.score, confidence: selfRating, question: card.question, ...prefs,
        durationMs: result.durationMs, provider: result.provider
      };
      const history = [...(previous?.history || []), entry].slice(-24);
      saveConceptEvidence(material, result, now);
      if (insightPath !== material.id) insightConcept = '';
      insightPath = material.id;
      insightAttempt = '';
      material.reviews[index] = {
        ...result, step, due, history,
        firstScored: previous?.firstScored || (previous?.history || []).find((item) => Number.isFinite(item.score)) ||
          (Number.isFinite(entry.score) ? entry : null),
        practiceMs: (previous?.practiceMs || 0) + result.durationMs,
        lastRubricScore: result.score ?? previous?.score ?? previous?.lastRubricScore ?? null
      };
      updateActiveDay();
      void saveState();
      render();
      showToast('Review set for ' + new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(due) + '.', false);
    }
  }


  function startEditor(editor) {
    if (document.hidden || editor.readOnly) return;
    const timer = editorTime.get(editor) || { total: 0, since: null };
    timer.since ??= performance.now();
    editorTime.set(editor, timer);
  }

  function pauseEditor(editor) {
    const timer = editorTime.get(editor);
    if (!timer) return 0;
    if (timer.since !== null) timer.total += performance.now() - timer.since;
    timer.since = null;
    return Math.round(timer.total);
  }

  function releaseMicrophone(session) {
    clearTimeout(session.timer);
    session.stream?.getTracks().forEach((track) => track.stop());
  }

  function finishVoice(session, message) {
    if (voiceSession !== session) return;
    voiceSession = null;
    releaseMicrophone(session);
    session.button.textContent = 'Start microphone';
    session.button.removeAttribute('data-voice-state');
    session.button.disabled = false;
    session.button.setAttribute('aria-pressed', 'false');
    session.upload.disabled = false;
    session.status.textContent = message;
    if (document.activeElement !== session.editor) pauseEditor(session.editor);
  }

  function stopVoice() {
    const session = voiceSession;
    if (!session) return;
    session.controller?.abort();
    if (session.recorder?.state === 'recording') session.recorder.stop();
    finishVoice(session, 'Audio capture cancelled.');
  }

  function beginVoice(article, language) {
    const session = { language, button: $('[data-action="mic"]', article),
      upload: $('[data-action="upload-audio"]', article), editor: $('.answer-input', article),
      status: $('.voice-status', article) };
    voiceSession = session;
    session.upload.disabled = true;
    return session;
  }

  async function transcribeVoice(session, audio, filename) {
    if (voiceSession !== session) return;
    releaseMicrophone(session);
    if (!audio.size || audio.size > 15 * 1024 * 1024) {
      return finishVoice(session, audio.size ? 'Audio must be 15 MB or smaller.' : 'No audio was recorded. Try again.');
    }
    pauseEditor(session.editor);
    session.button.textContent = 'Transcribing…';
    session.button.dataset.voiceState = 'transcribing';
    session.button.disabled = true;
    session.button.setAttribute('aria-pressed', 'false');
    session.status.textContent = 'Transcribing audio with Groq…';
    session.controller = new AbortController();
    const form = new FormData();
    form.append('audio', audio, filename);
    form.append('language', session.language);
    try {
      const response = await fetch('/api/transcribe', { method: 'POST', body: form,
        signal: AbortSignal.any([session.controller.signal, AbortSignal.timeout(32000)]) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.text) throw new Error(result.error || 'Transcription failed. Try again or type your answer.');
      if (voiceSession !== session || !session.editor.isConnected) return;
      const answer = [session.editor.value.trimEnd(), result.text].filter(Boolean).join(' ');
      session.editor.value = answer.slice(0, session.editor.maxLength);
      session.editor.dispatchEvent(new Event('input', { bubbles: true }));
      finishVoice(session, answer.length > session.editor.maxLength
        ? 'Transcript added up to the answer limit. Review and edit before checking.'
        : 'Transcript added. Review or edit before checking your answer.');
      session.editor.focus();
    } catch (error) {
      finishVoice(session, error.name === 'TimeoutError'
        ? 'Transcription timed out. Try again or type your answer.'
        : error.message || 'Transcription failed. Try again or type your answer.');
    }
  }

  async function startVoice(button, language) {
    const article = button.closest('.practice-item');
    if (voiceSession?.button === button) {
      if (voiceSession.recorder?.state !== 'recording') return stopVoice();
      button.disabled = true;
      voiceSession.status.textContent = 'Finishing recording…';
      voiceSession.recorder.stop();
      return;
    }
    if (voiceSession || $('.answer-input', article).readOnly) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      $('.voice-status', article).textContent = 'Recording is unavailable here. Use Upload audio or type your answer.';
      return;
    }
    window.speechSynthesis?.cancel();
    const session = beginVoice(article, language);
    button.textContent = 'Cancel microphone';
    button.setAttribute('aria-pressed', 'true');
    session.status.textContent = 'Waiting for microphone permission…';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      session.stream = stream;
      if (voiceSession !== session) return releaseMicrophone(session);
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      session.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => finishVoice(session, 'Recording failed. Use Upload audio or try again.');
      recorder.onstop = () => {
        const type = recorder.mimeType || chunks[0]?.type || 'audio/webm';
        const extension = type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : 'webm';
        void transcribeVoice(session, new Blob(chunks, { type }), 'recording.' + extension);
      };
      recorder.start();
      startEditor(session.editor);
      button.textContent = 'Stop microphone';
      button.dataset.voiceState = 'recording';
      session.status.textContent = 'Recording… Click Stop microphone when finished.';
      session.timer = setTimeout(() => {
        if (recorder.state === 'recording') {
          button.disabled = true;
          recorder.stop();
        }
      }, 120000);
    } catch (error) {
      if (voiceSession !== session) return;
      finishVoice(session, error.name === 'NotAllowedError'
        ? 'Microphone permission denied. Allow it in the address bar, or use Upload audio.'
        : 'Microphone unavailable. Check your input device, or use Upload audio.');
    }
  }

  function readAloud(text, language) {
    if (!text || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      return showToast('Read aloud is unavailable in this browser.', true);
    }
    if (voiceSession) return showToast('Stop the microphone before reading aloud.', true);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const locale = languages[language]?.locale || 'en-IN';
    utterance.lang = locale;
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find((voice) => voice.lang.toLowerCase() === locale.toLowerCase()) ||
      voices.find((voice) => voice.lang.split('-')[0] === locale.split('-')[0]);
    if (preferred) utterance.voice = preferred;
    utterance.onerror = ({ error }) => {
      if (error !== 'canceled' && error !== 'interrupted') showToast('This device could not read the selected language aloud.', true);
    };
    window.speechSynthesis.speak(utterance);
  }

  async function changePathPreferences(event) {
    const form = event.target;
    if (form.id !== 'path-preferences') return;
    event.preventDefault();
    if (!canEditWorkspace()) return;
    const material = getMaterial(selectedId);
    if (!material) return;
    const prefs = { level: form.elements.level.value, language: form.elements.language.value };
    const indicator = $('[role="status"]', form);
    const button = $('button', form);
    button.disabled = true;
    indicator.textContent = 'Adapting this path…';
    const version = sessionVersion;
    try {
      if (material.sourceUnavailable) throw new Error('Open this path on the device where the full source is stored to regenerate it.');
      const path = await generateLearningPath(material.title, material.source, material.goal || '', prefs,
        (message) => { indicator.textContent = message; }, material.importDetails?.pages);
      if (version !== sessionVersion || !form.isConnected) return;
      reportAiResult(path.mode);
      if (path.mode === 'local') throw new Error('AI is unavailable. Your current path and progress are still saved.');
      const adapted = validateLearningPath(path, material.title, material.source, material.goal || '', prefs);
      const priorCards = material.flashcards.map((card, index) => ({ type: card.type || 'Recall', key: card.slotKey || String(index) }));
      const flashcards = adapted.flashcards.map((card) => {
        const oldIndex = priorCards.findIndex((old) => old.type === card.type);
        const key = oldIndex === -1 ? 'adapted-' + crypto.randomUUID() : priorCards.splice(oldIndex, 1)[0].key;
        return { ...card, slotKey: key };
      });
      material.assessmentConcepts ||= [...(material.concepts || [])];
      Object.assign(material, prefs, { updatedAt: Date.now(), flashcards, summary: adapted.summary, concepts: adapted.concepts,
        relationships: adapted.relationships, sourceQuotes: adapted.sourceQuotes, application: adapted.application,
        applicationAnswer: adapted.applicationAnswer, mode: adapted.mode, contentLanguage: adapted.contentLanguage,
        ...(adapted.document ? { document: adapted.document, conceptReferences: adapted.conceptReferences } : {}) });
      void saveState();
      render();
      showToast('Learning path updated. Saved assessments are preserved.', false);
    } catch (error) {
      indicator.textContent = error.message || 'Unable to adapt this path.';
    } finally {
      button.disabled = false;
    }
  }

  function misconceptionRecords(material) {
    if (material.misconceptionRecords) return material.misconceptionRecords;
    return [...new Map(responses(material).flatMap((item) => (item.misconceptions || []).map((entry) => [entry.claim, entry]))).values()];
  }

  function unresolvedClaims(material) {
    return misconceptionRecords(material).filter((item) => !item.correctedAt).map((item) => item.claim);
  }

  function saveConceptEvidence(material, result, now) {
    if (!Number.isFinite(result.score)) return;
    const records = new Map(misconceptionRecords(material).map((item) => [item.claim, item]));
    for (const item of result.misconceptions) records.set(item.claim, { ...item, detectedAt: now });
    for (const item of result.resolvedClaims) {
      if (records.has(item.claim) && !result.misconceptions.some(({ claim }) => claim === item.claim)) {
        records.set(item.claim, { ...records.get(item.claim), correctedAt: now, correctedAnswer: item.learnerExcerpt, correctionEvidence: item.evidence });
      }
    }
    material.misconceptionRecords = [...records.values()];
    const insights = new Map((material.conceptInsights || []).map((item) => [item.concept, item]));
    for (const item of result.conceptResults) {
      if (!assessedScore(item) || !assessedConcepts(material).includes(item.concept)) continue;
      const relevant = result.misconceptions.filter(({ claim }) =>
        claim.includes(item.learnerExcerpt) || item.learnerExcerpt.includes(claim));
      insights.set(item.concept, { ...item, at: now, misconceptions: relevant });
    }
    material.conceptInsights = [...insights.values()];
  }

  function conceptBand(entry) {
    if (!assessedScore(entry)) return { css: 'unassessed', label: 'Not assessed' };
    if (entry.score >= 3) return { css: 'mastered', label: 'Mastered' };
    if (entry.score === 2) return { css: 'partial', label: 'Partially understood' };
    return { css: 'misunderstood', label: 'Misunderstood' };
  }

  function reportDate(at) {
    return Number.isFinite(at) ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(at) : '';
  }

  function attemptHistory(material) {
    const items = Object.entries(material.reviews || {}).flatMap(([key, review]) => {
      const entries = [...(review.history || [])];
      if (review.firstScored && !entries.some((item) => item.at === review.firstScored.at)) entries.unshift(review.firstScored);
      return entries.map((item) => ({ ...item, key, question: item.question || prompts(material).find((card) => card.key === key)?.question || 'Earlier prompt' }));
    });
    return items.filter((item) => Number.isFinite(item.at)).sort((a, b) => a.at - b.at);
  }

  function learningDuration(milliseconds) {
    const seconds = Math.round(milliseconds / 1000);
    return Math.floor(seconds / 60) + 'm ' + seconds % 60 + 's';
  }

  function renderInsights() {
    const root = $('#learning-insights');
    const material = getMaterial(insightPath) || getMaterial(selectedId) || state.materials[0];
    if (!material) {
      root.innerHTML = '<p>Add a learning path to see assessment insights.</p>';
      return;
    }
    insightPath = material.id;
    const choices = state.materials.map((item) => '<option value="' + escapeHtml(item.id) + '"' +
      (item.id === insightPath ? ' selected' : '') + '>' + escapeHtml(item.title) + '</option>').join('');
    const concepts = assessedConcepts(material);
    const insights = new Map((material.conceptInsights || []).map((item) => [item.concept, item]));
    const active = concepts.includes(insightConcept) ? insightConcept : concepts.find((name) => insights.has(name)) || concepts[0];
    insightConcept = active;
    const conceptButtons = concepts.map((name) => {
      const band = conceptBand(insights.get(name));
      return '<button class="heat-cell ' + band.css + '" data-action="insight-concept" data-index="' + escapeHtml(name) +
        '" aria-pressed="' + (name === active) + '"><strong>' + escapeHtml(name) + '</strong><span>' + band.label + '</span></button>';
    }).join('');
    const item = insights.get(active);
    const detail = active ? '<div class="insight-detail"><h3>' + escapeHtml(active) + '</h3>' +
      (assessedScore(item) ? '<p><strong>Concept mastery</strong> ' + (item.score * 25) + '%</p><p><strong>AI feedback</strong> ' +
        escapeHtml(item.feedback) + '</p><p><strong>Recommended activity</strong> ' + escapeHtml(item.activity) +
        '</p><p><strong>Original source evidence</strong></p><blockquote>' + escapeHtml(item.evidence) +
        '</blockquote>' + (item.misconceptions?.length ? misconceptionMarkup(item.misconceptions) : '<p>No linked misconception was saved for this assessment.</p>')
        : '<p>Concept mastery will appear after a saved assessment cites relevant learner and source excerpts.</p>') + '</div>' : '';
    const history = attemptHistory(material);
    const scored = history.filter((entry) => Number.isFinite(entry.score));
    const first = scored[0];
    const last = scored.at(-1);
    const attempt = scored.find((entry) => entry.key + '-' + entry.at === insightAttempt) || last;
    const delta = last && first && scored.length > 1 ? last.score - first.score : null;
    const scoreLabel = (entry) => entry ? entry.score + '%' : 'Not assessed';
    const chart = scored.slice(-12).map((entry, index) => {
      const key = entry.key + '-' + entry.at;
      return '<button type="button" class="chart-bar" data-action="insight-attempt" data-index="' + escapeHtml(key) +
        '" aria-pressed="' + (entry === attempt) + '" style="--score:' + entry.score + '%" title="' +
        escapeHtml(reportDate(entry.at) + ' ' + scoreLabel(entry)) + '"><span class="bar-value">' + scoreLabel(entry) +
        '</span><span class="bar-track"><span></span></span><span>Attempt ' + (scored.length - Math.min(scored.length, 12) + index + 1) + '</span></button>';
    }).join('');
    const names = (entries) => entries.length ? escapeHtml(entries.join(', ')) : 'No evidence yet';
    const mastered = concepts.filter((name) => conceptBand(insights.get(name)).css === 'mastered');
    const weak = concepts.filter((name) => assessedScore(insights.get(name)) && insights.get(name).score < 3);
    const corrected = misconceptionRecords(material).filter((entry) => entry.correctedAt);
    const revisions = weak.map((name) => '<li><strong>' + escapeHtml(name) + '</strong> ' + escapeHtml(insights.get(name).activity) + '</li>').join('');
    const reviewTopics = revisions || responses(material).filter((review) => review.due <= Date.now() && review.nextStep)
      .map((review) => '<li>' + escapeHtml(review.nextStep) + '</li>').join('');
    const time = responses(material).reduce((sum, review) => sum + (review.practiceMs || 0), 0);
    const historyRows = history.slice().reverse().map((entry) => '<tr><td>' + escapeHtml(reportDate(entry.at)) + '</td><td>' +
      escapeHtml(entry.question) + '</td><td>' + escapeHtml([levels[entry.level], languages[entry.language]?.label].filter(Boolean).join(' / ') || 'Earlier attempt') + '</td><td>' + (Number.isFinite(entry.score) ? scoreLabel(entry) : 'Guided self-check') + '</td></tr>').join('');
    root.innerHTML = '<label for="insight-path">Learning path</label><select id="insight-path" class="text-input">' + choices + '</select>' +
      '<section class="insight-panel"><h2>Misconception Heatmap</h2><p>Select a concept to see the evidence behind its status.</p>' +
      '<div class="heat-grid">' + conceptButtons + '</div>' + detail + '</section>' +
      '<section class="insight-panel" id="improvement-report"><div class="report-heading"><div><h2>Learning Improvement Report</h2><p>' +
      escapeHtml(material.title) + '</p></div><button class="small-action" data-action="print-report">Print or save PDF</button></div>' +
      '<dl class="report-metrics"><div><dt>Initial assessment</dt><dd>' + scoreLabel(first) + '</dd></div><div><dt>Latest assessment</dt><dd>' +
      scoreLabel(last) + '</dd></div><div><dt>Mastery change</dt><dd>' + (delta === null ? 'Need two scores' : (delta > 0 ? '+' : '') + delta + ' pts') +
      '</dd></div><div><dt>Measured answer time</dt><dd>' + (time ? learningDuration(time) : 'Not measured') + '</dd></div></dl>' +
      '<h3>Assessment progress</h3>' + (chart ? '<div class="progress-chart" aria-label="Scored assessment history">' + chart +
        '</div><p class="chart-detail">' + escapeHtml(reportDate(attempt.at) + ' · ' + attempt.question) + '</p>' : '<p>Save an AI assessment to start the chart.</p>') +
      '<h3>Concepts mastered</h3><p>' + names(mastered) + '</p><h3>Weak concepts</h3><p>' + names(weak) + '</p>' +
      '<h3>Corrected misconceptions</h3>' + (corrected.length ? '<ul>' + corrected.map((entry) => '<li><strong>' +
        escapeHtml(entry.claim) + '</strong><p>Corrected response: ' + escapeHtml(entry.correctedAnswer) + '</p><blockquote>' +
        escapeHtml(entry.correctionEvidence) + '</blockquote></li>').join('') + '</ul>' : '<p>No verified corrections saved yet.</p>') +
      '<h3>Recommended revision topics</h3>' + (reviewTopics ? '<ul>' + reviewTopics + '</ul>' : '<p>No topics are due from saved feedback.</p>') +
      '<h3>Assessment history</h3>' + (historyRows ? '<div class="report-table"><table><thead><tr><th>Date</th><th>Prompt</th><th>Learning settings</th><th>Score</th></tr></thead><tbody>' +
        historyRows + '</tbody></table></div>' : '<p>No saved assessments yet.</p>') + '</section>';
  }

  function setupNavigation() {
    document.querySelectorAll('.nav-item').forEach((item) => item.addEventListener('click', () => switchView(item.dataset.view)));
    document.querySelectorAll('[data-open-view]').forEach((item) => item.addEventListener('click', () => switchView(item.dataset.openView)));
    document.body.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      handlePracticeAction(button);
    });
    ['#add-knowledge-button', '#empty-add-button', '#library-add-button', '#library-empty-add'].forEach((selector) => $(selector).addEventListener('click', openAddDialog));
    $('#practice-content').addEventListener('change', (event) => {
      if (event.target.id !== 'path-select') return;
      selectedId = event.target.value;
      selectedStage = 0;
      renderPractice();
    });
    $('#practice-content').addEventListener('submit', changePathPreferences);
    $('#practice-content').addEventListener('change', (event) => {
      if (!event.target.matches('.audio-input')) return;
      const input = event.target;
      const file = input.files?.[0];
      input.value = '';
      const material = getMaterial(selectedId);
      const article = input.closest('.practice-item');
      if (!file || !material || voiceSession || $('.answer-input', article).readOnly) return;
      const session = beginVoice(article, preferencesFor(material).language);
      void transcribeVoice(session, file, file.name);
    });
    $('#learning-insights').addEventListener('change', (event) => {
      if (event.target.id !== 'insight-path') return;
      insightPath = event.target.value;
      insightConcept = '';
      insightAttempt = '';
      renderInsights();
      $('#insight-path')?.focus();
    });
    document.addEventListener('focusin', ({ target }) => {
      if (target.matches?.('.answer-input')) startEditor(target);
    });
    document.addEventListener('focusout', ({ target }) => {
      if (target.matches?.('.answer-input')) pauseEditor(target);
    });
    document.addEventListener('visibilitychange', () => {
      const editor = document.activeElement;
      if (editor?.matches('.answer-input')) (document.hidden ? pauseEditor : startEditor)(editor);
    });
    $('#knowledge-form').addEventListener('submit', handleKnowledgeSubmit);
    $('#help-button').addEventListener('click', () => $('#info-dialog').showModal());
    $('#map-reset').addEventListener('click', () => cytoscapeInstance && cytoscapeInstance.fit(undefined, 20));
    $('#choose-pdf').addEventListener('click', () => $('#pdf-input').click());
    $('#pdf-input').addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      const generate = $('#generate-button');
      const choose = $('#choose-pdf');
      if (generate.disabled) { event.target.value = ''; return; }
      generate.disabled = true;
      choose.disabled = true;
      $('#form-error').textContent = '';
      try {
        await extractPdf(file);
      } catch (error) {
        $('#document-progress').textContent = '';
        $('#form-error').textContent = error.message;
        showToast(error.message, true);
      } finally {
        generate.disabled = false;
        choose.disabled = false;
        event.target.value = '';
      }
    });
    $('#auth-button').addEventListener('click', () => {
      if (firebaseAuth && firebaseAuth.currentUser) {
        firebaseAuth.signOut().catch((error) => showToast(`Could not sign out: ${error.message}`, true));
      } else {
        showAuthMode(false);
        $('#auth-dialog').showModal();
      }
    });
    $('#auth-form').addEventListener('submit', (event) => {
      event.preventDefault();
      authenticate($('#auth-form').dataset.mode === 'register');
    });
    $('#google-button').addEventListener('click', async () => {
      const errorBox = $('#auth-error');
      if (!firebaseAuth) {
        errorBox.textContent = 'Firebase Authentication is unavailable.';
        return;
      }
      try {
        await firebaseAuth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider());
        $('#auth-dialog').close();
      } catch (error) {
        errorBox.textContent = error.message;
      }
    });
    $('#auth-login-tab').addEventListener('click', () => showAuthMode(false));
    $('#auth-register-tab').addEventListener('click', () => showAuthMode(true));
  }

  function showAuthMode(register) {
    $('#auth-form').dataset.mode = register ? 'register' : 'login';
    $('#auth-heading').textContent = register ? 'Create your account' : 'Welcome back';
    $('#auth-intro').textContent = register ? 'Save your progress and learn across devices.' : 'Sign in to pick up your saved learning paths.';
    $('#auth-submit').textContent = register ? 'Create account' : 'Sign in';
    $('#auth-password').autocomplete = register ? 'new-password' : 'current-password';
    $('#auth-login-tab').setAttribute('aria-pressed', String(!register));
    $('#auth-register-tab').setAttribute('aria-pressed', String(register));
    $('#auth-error').textContent = '';
  }

  async function authenticate(signUp) {
    const errorBox = $('#auth-error');
    errorBox.textContent = '';
    if (!firebaseAuth) {
      errorBox.textContent = 'Firebase Authentication is not configured. Add the Firebase web config to your .env file and restart the server.';
      return;
    }
    const email = $('#auth-email').value.trim();
    const password = $('#auth-password').value;
    if (!$('#auth-form').reportValidity()) return;
    try {
      if (signUp) await firebaseAuth.createUserWithEmailAndPassword(email, password);
      else await firebaseAuth.signInWithEmailAndPassword(email, password);
      $('#auth-dialog').close();
      showToast(signUp ? 'Account created. Your learning can now sync.' : 'Signed in. Syncing your workspace.', false);
    } catch (error) {
      errorBox.textContent = error.message || 'Authentication failed. Please try again.';
    }
  }

  async function setupFirebase() {
    try {
      const response = await fetch('/api/config');
      if (!response.ok) throw new Error(`Configuration request failed (${response.status}).`);
      const config = await response.json();
      if (config.documents) {
        documentLimits = config.documents;
        $('#document-limit-hint').textContent = 'Text limit: ' + documentLimits.maxBytes.toLocaleString() +
          ' UTF-8 bytes. PDF: up to ' + documentLimits.pdfPages + ' pages or ' + documentLimits.pdfBytes / (1024 * 1024) + ' MB.';
      }
      if (!config.firebase?.apiKey || !config.firebase?.authDomain || !config.firebase?.projectId || !config.firebase?.appId || !window.firebase) return;
      window.firebase.initializeApp(config.firebase);
      firebaseAuth = window.firebase.auth();
      firebaseDb = window.firebase.firestore();
      firebaseAuth.onAuthStateChanged(async (user) => {
        if (!user && !authenticatedUid) return;
        const version = ++sessionVersion;
        authenticatedUid = user?.uid || null;
        if ($('#copilot-view').classList.contains('active-view')) switchView('home');
        copilot.reset();
        if ($('#arcade-view').classList.contains('active-view')) switchView('home');
        cloudLoading = Boolean(user);
        cloudReady = false;
        saving = Promise.resolve();
        setCloudSync(user ? 'Checking cloud progress' : 'Local workspace');
        const key = user ? syncKey(user.uid) : STORAGE_KEY;
        let pendingLocal = false;
        try {
          const saved = localStorage.getItem(key);
          state = saved ? await originalSources.hydrate(normalizeState(JSON.parse(saved)), key) : clone(seed);
          pendingLocal = Boolean(saved && localStorage.getItem(key + '-pending'));
        } catch {
          state = clone(seed);
        }
        if (version !== sessionVersion) return;
        selectedId = '';
        insightPath = '';
        insightConcept = '';
        insightAttempt = '';
        render();
        if (!user) return;
        try {
          const document = await firebaseDb.doc('users/' + user.uid + '/workspace/knowledge').get({ source: 'server' });
          if (version !== sessionVersion) return;
          if (document.exists) {
            const remote = await originalSources.hydrate(normalizeState(document.data()), key);
            if (version !== sessionVersion) return;
            state = pendingLocal ? mergeWorkspace(remote, state) : remote;
            try { localStorage.setItem(key, JSON.stringify(await originalSources.packLocal(state, key))); } catch {}
          }
          cloudLoading = false;
          cloudReady = true;
          setCloudSync(document.exists ? 'Progress synced' : 'Ready to sync');
          render();
          if (pendingLocal) void saveState();
        } catch (error) {
          if (version !== sessionVersion) return;
          cloudLoading = false;
          setCloudSync('Cloud unavailable; saved on this device');
          showToast('Cloud progress could not load. You can keep working here and reload to retry.', true);
        }
      });
    } catch (error) {
      console.error('Firebase configuration could not be loaded.', error);
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    setupNavigation();
    void refreshAiStatus();
    await loadState();
    await setupFirebase();
  });
}());
