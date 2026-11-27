(() => {
  'use strict';

  const words = (value) => new Set(value.toLowerCase().match(/[\p{L}\p{M}\p{N}]{3,}/gu) || []);
  const generic = new Set(['the', 'what', 'which', 'how', 'about', 'explain', 'can', 'and', 'does', 'that', 'this', 'more', 'tell', 'its', 'why']);
  const yieldBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

  async function relevantExcerpts(material, question, previous, signal) {
    const currentTerms = [...words(question)].filter((term) => !generic.has(term));
    const previousTerms = [...words(previous.at(-1)?.question || '')].filter((term) => !generic.has(term));
    const rank = (text, concept = '') => {
      const terms = words(text + ' ' + concept);
      return currentTerms.filter((term) => terms.has(term)).length * 4 +
        previousTerms.filter((term) => terms.has(term)).length;
    };
    const best = [];
    function consider(text, source, concept) {
      const entry = { text: text.trim(), ...source };
      if (entry.text.length < 8 || best.some((match) => match.entry.text === entry.text)) return;
      best.push({ entry, score: rank(entry.text, concept) });
      best.sort((a, b) => b.score - a.score);
      if (best.length > 5) best.pop();
    }

    const refs = (material.conceptReferences || []).flatMap(({ name, references }) =>
      (references || []).map((ref) => ({ ...ref, name })));
    for (const { quote, firstPage, section, name } of refs) {
      if (quote) consider(quote.slice(0, 1800), {
        ...(firstPage > 0 ? { page: firstPage } : {}), ...(section > 0 ? { section } : {})
      }, name);
    }
    let section = 0;
    const pages = (material.source || '').split('\f');
    for (const [pageIndex, text] of pages.entries()) {
      for (let start = 0; start < text.length;) {
        let end = Math.min(text.length, start + 1600);
        if (end < text.length) {
          const boundary = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf('. ', end));
          if (boundary > start + 950) end = boundary + 1;
        }
        consider(text.slice(start, end), {
          ...(pages.length > 1 || material.document?.pages === 1 || material.importDetails?.pages === 1 ? { page: pageIndex + 1 } : {}),
          section: ++section
        });
        if (end === text.length) break;
        start = Math.max(start + 1, end - 160);
        if (section % 32 === 0) {
          await yieldBrowser();
          if (signal.aborted) return [];
        }
      }
    }
    return best.map(({ entry }) => entry);
  }

  window.createDnaCopilot = ({ root, context }) => {
    const path = root.querySelector('#copilot-path');
    const log = root.querySelector('#copilot-log');
    const form = root.querySelector('#copilot-form');
    const editor = root.querySelector('#copilot-question');
    const status = root.querySelector('#copilot-status');
    const send = root.querySelector('#copilot-send');
    let messages = [], pending = null;

    function render() {
      const { materials, selectedId } = context();
      const active = path.value || selectedId;
      path.replaceChildren(...materials.map(({ id, title }) => new Option(title, id)));
      if (materials.some(({ id }) => id === active)) path.value = active;
      if (!materials.length) path.add(new Option('Add a learning path first', ''));
      path.disabled = Boolean(pending || messages.length || !materials.length);
      send.disabled = Boolean(pending || !materials.length);
      editor.disabled = !materials.length;
      log.replaceChildren();
      for (const { role, text, citations } of messages) {
        const bubble = document.createElement('article');
        bubble.className = 'copilot-bubble ' + role;
        const speaker = document.createElement('strong');
        speaker.textContent = role === 'user' ? 'You' : 'DNA Copilot';
        const body = document.createElement('p');
        body.textContent = text;
        bubble.append(speaker, body);
        if (citations?.length) {
          const sources = document.createElement('details');
          const heading = document.createElement('summary');
          heading.textContent = 'Source excerpts';
          sources.append(heading);
          for (const { page, section, quote } of citations) {
            const evidence = document.createElement('blockquote');
            evidence.textContent = (page ? 'Page ' + page : section ? 'Source section ' + section : 'Original source') + ' · ' + quote;
            sources.append(evidence);
          }
          bubble.append(sources);
        }
        log.append(bubble);
      }
      log.scrollTop = log.scrollHeight;
    }

    function reset() {
      pending?.abort();
      pending = null;
      messages = [];
      editor.value = '';
      status.textContent = '';
      render();
    }

    root.querySelector('#copilot-new').addEventListener('click', () => { reset(); editor.focus(); });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const question = editor.value.trim();
      const current = context();
      const material = current.materials.find(({ id }) => id === path.value);
      if (!question || !material || pending) return;
      const previous = [];
      for (let i = 0; i < messages.length; i += 2) {
        previous.push({ question: messages[i].text, answer: messages[i + 1].text });
      }
      const controller = new AbortController();
      pending = controller;
      messages.push({ role: 'user', text: question });
      editor.value = '';
      render();
      status.textContent = 'Finding relevant passages…';
      try {
        const excerpts = await relevantExcerpts(material, question, previous, controller.signal);
        if (controller.signal.aborted) return;
        if (!excerpts.length) throw new Error('This path has no readable source on this device. Open a path with available source text.');
        status.textContent = 'DNA Copilot is answering…';
        const response = await fetch('/api/copilot', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: material.title, question, excerpts, previous: previous.slice(-3), ...current.preferences(material) }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(75000)])
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.answer) throw new Error(result.error || 'Could not contact DNA Copilot.');
        if (pending !== controller) return;
        messages.push({ role: 'assistant', text: result.answer, citations: result.citations });
        status.textContent = '';
      } catch (error) {
        if (pending !== controller) return;
        messages.pop();
        editor.value = question;
        status.textContent = error.name === 'TimeoutError' ? 'The request timed out. Try again.' : error.message;
      } finally {
        if (pending === controller) {
          pending = null;
          render();
          if (root.classList.contains('active-view')) editor.focus();
        }
      }
    });
    return {
      reset,
      refresh() {
        if (!messages.length && !pending) path.value = context().selectedId;
        render();
      }
    };
  };
})();
