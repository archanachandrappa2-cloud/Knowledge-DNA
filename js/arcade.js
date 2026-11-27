(() => {
  'use strict';

  const games = {
    quiz: ['AI Quiz Challenge', 'Choose the best answer from four options.'],
    rapid: ['Rapid Fire', 'Decide whether each statement is true or false.'],
    match: ['Concept Match', 'Match each concept to its definition.'],
    flash: ['Memory Flashcards', 'Recall each answer, then flip the card to check.']
  };
  const truth = { en: ['True', 'False'], kn: ['ಸತ್ಯ', 'ಸುಳ್ಳು'], hi: ['सही', 'गलत'] };
  const shuffle = (values) => values.reduce((result, value) => {
    const index = Math.floor(Math.random() * (result.length + 1));
    result.push(result[index]);
    result[index] = value;
    return result;
  }, []);

  window.createKnowledgeArcade = ({ root, getContext, save, escapeHtml }) => {
    let pathId = '', session = null, timer, pending, epoch = 0;
    const text = escapeHtml;
    const button = (label, action, extra = '', primary = false) =>
      '<button type="button" class="button ' + (primary ? 'button-dark' : 'arcade-option') + '" data-arcade="' + action + '" ' + extra + '>' + text(label) + '</button>';
    const stop = () => clearInterval(timer);
    const reset = () => { epoch++; pending?.abort(); pending = null; session = null; stop(); };
    const materialFrom = (context) => context.materials.find(({ id }) => id === pathId) ||
      context.materials.find(({ id }) => id === context.selectedId) || context.materials[0];

    function menu(error = '') {
      const context = getContext();
      const material = materialFrom(context);
      const history = context.history.filter((record) => record.pathId === material?.id);
      if (!material) {
        root.innerHTML = '<p>Add a learning path with source material to start playing.</p>' + button('Add knowledge', 'add', '', true);
        return;
      }
      pathId = material.id;
      root.innerHTML =
        '<label class="field-label" for="arcade-path">Learning path</label><select class="text-input" id="arcade-path">' +
        context.materials.map(({ id, title }) => '<option value="' + text(id) + '"' + (id === pathId ? ' selected' : '') + '>' + text(title) + '</option>').join('') +
        '</select><p class="language-note">' + text(context.preferences(material).level) + ' · ' +
        text({ en: 'English', hi: 'Hindi', kn: 'Kannada' }[context.preferences(material).language]) + '</p>' +
        (error ? '<p class="form-error" role="alert">' + text(error) + '</p>' : '') +
        '<label class="arcade-timer-setting"><input type="checkbox" id="arcade-timed"> 20-second timer per Rapid Fire question</label>' +
        '<div class="arcade-grid">' + Object.entries(games).map(([key, [title, description]]) =>
          '<article class="arcade-tile"><h3>' + title + '</h3><p>' + description + '</p>' + button('Play ' + title, 'start', 'data-kind="' + key + '"', true) + '</article>').join('') +
        '</div><section class="arcade-feedback"><h3>Game history</h3><p>' +
        history.reduce((total, record) => total + record.xp, 0) + ' XP in saved games for this path.</p>' +
        (history.length ? '<ul>' + history.slice(0, 8).map((record) =>
          '<li>' + text(games[record.kind][0]) + ' · ' + record.correct + '/5 · ' + record.xp + ' XP · ' +
          text(new Date(record.at).toLocaleDateString()) + '</li>').join('') + '</ul>' : '<p>No games completed for this path yet.</p>') + '</section>';
    }

    function excerptsFor(material, weak) {
      const values = (material.conceptReferences || []).flatMap(({ name, references }) =>
        references.filter(({ quote }) => typeof quote === 'string' && quote.trim()).map((ref) => ({
          text: ref.quote.slice(0, 5500), concept: name.slice(0, 180),
          ...(ref.firstPage > 0 ? { page: ref.firstPage } : {}),
          ...(ref.section > 0 ? { section: ref.section } : {})
        })));
      const distinct = new Map();
      values.sort((a, b) => Number(weak.includes(b.concept)) - Number(weak.includes(a.concept)));
      for (const value of values) if (!distinct.has(value.text)) distinct.set(value.text, value);
      if (distinct.size) {
        let total = 0;
        return [...distinct.values()].filter(({ text: excerpt }) => {
          if (total + excerpt.length > 10000) return false;
          total += excerpt.length;
          return true;
        }).slice(0, 18);
      }
      if (material.document && material.source.length > 11000) return [];
      const source = material.source || '';
      if (source.length <= 11000) return source.trim() ? (source.match(/[\s\S]{1,5500}/g) || []).map((part) => ({ text: part })) : [];
      return [{ text: source.slice(0, 5500) }, { text: source.slice(-5500) }];
    }

    async function start(kind, timed) {
      const context = getContext();
      const material = materialFrom(context);
      if (!material || !Object.hasOwn(games, kind)) return;
      const weak = (material.conceptInsights || []).filter(({ score }) => Number.isFinite(score) && score < 3)
        .sort((a, b) => a.score - b.score).slice(0, 8).map(({ concept }) => concept.slice(0, 140));
      const excerpts = excerptsFor(material, weak);
      if (!excerpts.length) return menu('There is insufficient source evidence to generate this game.');
      reset();
      const current = epoch;
      pending = new AbortController();
      root.innerHTML = '<p role="status" class="arcade-loading">Generating ' + games[kind][0] + ' from your learning path…</p>' + button('Choose Another Game', 'menu');
      try {
        const { language, level } = context.preferences(material);
        const response = await fetch('/api/arcade', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, timed, title: material.title, language, level, weak, excerpts }),
          signal: AbortSignal.any([pending.signal, AbortSignal.timeout(55000)])
        });
        const payload = await response.json();
        if (!response.ok || payload.mode !== 'groq' || payload.items?.length !== 5) throw new Error(payload.error || 'Could not load a verified game.');
        if (epoch !== current) return;
        const items = payload.items.map((item) => ({ ...item,
          options: kind === 'quiz' ? shuffle([item.answer, ...item.distractors]) : null
        }));
        session = { kind, timed, language, items, index: 0, correct: 0, missed: [], solved: [],
          pathId: material.id, owner: context.owner, definitions: shuffle(items.map(({ answer }) => answer)) };
        advanceTimer();
        render();
      } catch (error) {
        if (epoch === current) menu(error.name === 'TimeoutError' ? 'Game generation timed out. Try again.' : error.message);
      } finally {
        if (epoch === current) pending = null;
      }
    }

    function advanceTimer() {
      stop();
      if (session.kind !== 'rapid' || !session.timed) return;
      session.deadline = Date.now() + 20000;
      timer = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((session.deadline - Date.now()) / 1000));
        const clock = root.querySelector('#arcade-clock');
        if (clock) clock.textContent = remaining + 's left';
        if (!remaining) answer(null);
      }, 200);
    }

    function answer(value) {
      if (!session || session.feedback) return;
      stop();
      const item = session.items[session.index];
      mark(item, value === item.answer, value === null ? 'Time is up.' : '');
    }

    function mark(item, correct, note = '') {
      if (correct) session.correct++;
      else session.missed.push(item);
      session.feedback = { item, correct, note };
      render();
      root.querySelector('[data-arcade="next"]')?.focus();
    }

    function finish() {
      stop();
      const { kind, correct, missed, timed, pathId: completedPath, owner } = session;
      const xp = correct * 10;
      const revision = [...new Set(missed.map(({ concept }) => concept))];
      const saved = save(owner, { id: crypto.randomUUID(), pathId: completedPath, kind, correct, xp, at: Date.now(), revision });
      root.innerHTML = '<article class="arcade-tile" tabindex="-1"><h3>Game complete</h3><p class="arcade-score">' + correct + '/5 · ' + xp + ' XP</p><p>' +
        (kind === 'flash' ? 'Self-marked recall score.' : 'Arcade practice score.') + ' Verified mastery is tracked separately.</p>' +
        (!saved ? '<p role="alert">This result could not be saved to the current workspace.</p>' : '') +
        (revision.length ? '<h4>Targeted revision</h4><ul>' + missed.map(({ concept, explanation, quote, page, section }) =>
          '<li><strong>' + text(concept) + '</strong> — ' + text(explanation) + '<br>' +
          text(citation({ page, section }) + ' “' + quote + '”') + '</li>').join('') + '</ul>' : '<p>All five items correct.</p>') + '</article><div class="arcade-actions">' +
        button('Play Again', 'start', 'data-kind="' + kind + '" data-timed="' + timed + '"', true) +
        button('Choose Another Game', 'menu') + '</div>';
      root.querySelector('article')?.focus();
      session = null;
    }

    function citation({ page, section }) {
      return page ? 'Source page ' + page : section ? 'Source section ' + section : 'Original source';
    }

    function render() {
      const { kind, items, index, correct, feedback, flipped, deadline, solved, definitions, selected, language } = session;
      const item = items[index];
      const heading = '<div class="arcade-status"><strong>' + games[kind][0] + '</strong><span>Round ' + (index + 1) + '/5 · ' + (correct * 10) + ' XP</span>' +
        (kind === 'rapid' && session.timed && !feedback ? '<span id="arcade-clock">' + Math.ceil((deadline - Date.now()) / 1000) + 's left</span>' : '') +
        '</div><progress max="5" value="' + (index + (feedback ? 1 : 0)) + '" aria-label="Game progress"></progress>';
      let controls = '';
      if (feedback) {
        const { item: shown, correct: right, note } = feedback;
        controls = '<div class="arcade-feedback ' + (right ? 'correct' : 'incorrect') + '" role="status"><strong>' +
          text(note || (right ? 'Correct' : 'Review this one')) + '</strong><p>' +
          text(kind === 'rapid' ? truth[language][shown.answer === 'true' ? 0 : 1] : shown.answer) +
          '</p><p>' + text(shown.explanation) + '</p><blockquote>' + text(citation(shown) + ' · ' + shown.quote) + '</blockquote></div>' +
          button(index === 4 ? 'See results' : 'Next', 'next', '', true);
      } else if (kind === 'match') {
        controls = '<p>Choose a concept, then its definition.</p><div class="arcade-grid"><div><h4>Concepts</h4>' +
          items.map(({ prompt }, i) => solved.includes(i) ? '' : button(prompt, 'concept', 'data-index="' + i + '" aria-pressed="' + (selected === i) + '"')).join('') +
          '</div><div><h4>Definitions</h4>' + definitions.map((definition, i) =>
            solved.some((x) => items[x].answer === definition) ? '' : button(definition, 'definition', 'data-index="' + i + '"' + (selected == null ? ' disabled' : ''))).join('') + '</div></div>';
      } else if (kind === 'flash') {
        controls = flipped ? '<div class="arcade-feedback"><p>' + text(item.answer) + '</p><p>' + text(item.explanation) + '</p></div>' +
          '<div class="arcade-choices">' + button('I recalled it', 'recall', 'data-index="1"', true) + button('Still learning', 'recall', 'data-index="0"') + '</div>' : button('Flip card', 'flip', '', true);
      } else {
        const options = kind === 'rapid' ? truth[language] : item.options;
        controls = '<div class="arcade-grid">' + options.map((label, i) => button(label, 'answer', 'data-index="' + i + '"')).join('') + '</div>';
      }
      root.innerHTML = '<article class="arcade-tile">' + heading +
        (kind === 'match' ? feedback ? '<h3>' + text(feedback.item.prompt) + '</h3>' : '' : '<h3>' + text(item.prompt) + '</h3>') +
        controls + '</article><div class="arcade-actions">' + button('Choose Another Game', 'menu') + '</div>';
    }

    root.addEventListener('change', (event) => {
      if (event.target.id === 'arcade-path') { pathId = event.target.value; menu(); }
    });
    root.addEventListener('click', (event) => {
      const target = event.target.closest('[data-arcade]');
      if (!target) return;
      const { arcade, kind, timed, index } = target.dataset;
      if (arcade === 'menu') { reset(); menu(); return; }
      if (arcade === 'add') { getContext().add(); return; }
      if (arcade === 'start') { void start(kind, timed === 'true' || Boolean(root.querySelector('#arcade-timed')?.checked)); return; }
      if (!session) return;
      const i = Number(index);
      const item = session.items[session.index];
      if (arcade === 'answer') answer(session.kind === 'rapid' ? ['true', 'false'][i] : item.options[i]);
      if (arcade === 'flip') { session.flipped = true; render(); root.querySelector('[data-arcade="recall"]')?.focus(); }
      if (arcade === 'recall') mark(item, i === 1);
      if (arcade === 'concept') { session.selected = i; render(); root.querySelector('[data-arcade="definition"]')?.focus(); }
      if (arcade === 'definition') {
        const chosen = session.items[session.selected];
        session.solved.push(session.selected);
        session.selected = null;
        mark(chosen, session.definitions[i] === chosen.answer);
      }
      if (arcade === 'next') {
        if (session.index === 4) return finish();
        session.index++;
        session.flipped = false;
        session.feedback = null;
        advanceTimer();
        render();
        root.querySelector('h3')?.setAttribute('tabindex', '-1');
        root.querySelector('h3')?.focus();
      }
    });

    return {
      open() { reset(); pathId = getContext().selectedId; menu(); },
      refresh() {
        if (root.querySelector('#arcade-path, [data-arcade="add"]')) menu();
      },
      leave: reset
    };
  };
})();
