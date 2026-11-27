
(function () {
  'use strict';

  const archiveThreshold = 24000;
  const cloudBudget = 790000;
  const codec = new TextEncoder();
  const remembered = new Set();
  let database;

  function open() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('knowledge-dna-documents', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('sources');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }

  async function access(key, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('sources', value === undefined ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('sources');
      const request = value === undefined ? store.get(key) : store.put(value, key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function sourceKey(workspace, material) {
    return workspace + '/' + material.id;
  }

  function isLarge(material) {
    return Boolean(material.document || material.sourceStored) || codec.encode(material.source).length > archiveThreshold;
  }

  async function remember(workspace, material) {
    if (!isLarge(material) || !material.source) return;
    const key = sourceKey(workspace, material);
    if (!remembered.has(key)) {
      await access(key, material.source);
      remembered.add(key);
    }
  }

  async function compress(source) {
    const stream = new Blob([JSON.stringify(source)]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (let index = 0; index < bytes.length; index += 8192) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
    }
    return btoa(binary);
  }

  async function decompress(archive) {
    const bytes = Uint8Array.from(atob(archive), (char) => char.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }

  async function packLocal(state, workspace) {
    const materials = [];
    for (const material of state.materials) {
      if (!isLarge(material)) {
        materials.push(material);
        continue;
      }
      try {
        await remember(workspace, material);
        const { sourceArchive, sourceUnavailable, ...entry } = material;
        materials.push({ ...entry, source: '', sourceStored: true });
      } catch {
        // Preserve the exact source in browser storage if IndexedDB is unavailable.
        materials.push(material);
      }
    }
    return { ...state, materials };
  }

  async function packCloud(state) {
    const materials = state.materials.map((material) => {
      if (!isLarge(material)) return material;
      const { sourceArchive, sourceUnavailable, ...entry } = material;
      return { ...entry, source: '', sourceStored: true };
    });
    const output = { ...state, materials };
    let available = cloudBudget - codec.encode(JSON.stringify(output)).length;
    for (const [index, material] of state.materials.entries()) {
      if (!isLarge(material) || available <= 0) continue;
      try {
        const archive = material.source ? (window.CompressionStream ? await compress(material.source) : '') : material.sourceArchive;
        if (!archive) continue;
        if (archive.length + 64 <= available) {
          materials[index].sourceArchive = archive;
          available -= archive.length + 64;
        }
      } catch {
        // Source stays on this device. Reviews and evidence remain eligible for cloud sync.
      }
    }
    return output;
  }

  async function hydrate(state, workspace) {
    const materials = [];
    for (const material of state.materials) {
      if (!material.sourceStored || material.source) {
        materials.push(material);
        continue;
      }
      const key = sourceKey(workspace, material);
      const { sourceArchive, ...entry } = material;
      let source = '';
      try {
        source = await access(key) || '';
        if (source) remembered.add(key);
      } catch {}
      if (!source && sourceArchive) {
        try {
          source = await decompress(sourceArchive);
          await remember(workspace, { ...entry, source }).catch(() => {});
        } catch {}
      }
      materials.push({ ...entry, ...(sourceArchive && !source ? { sourceArchive } : {}),
        source, sourceUnavailable: !source });
    }
    return { ...state, materials };
  }

  window.knowledgeSources = { remember, packLocal, packCloud, hydrate };
}());
