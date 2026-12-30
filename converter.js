(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('jszip'));
  } else {
    root.MrpackConverter = factory(root.JSZip);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (JSZip) {
  'use strict';

  const MAX_INDEX_BYTES = 5 * 1024 * 1024;
  const DOWNLOAD_TIMEOUT_MS = 120000;
  const DEFAULT_CONCURRENCY = 4;

  const LOADER_LABELS = {
    'fabric-loader': 'Fabric',
    'quilt-loader': 'Quilt',
    forge: 'Forge',
    neoforge: 'NeoForge'
  };

  class ConversionError extends Error {
    constructor(message) {
      super(message);
      this.name = 'ConversionError';
    }
  }

  function createAbortError() {
    const error = new Error('Conversion cancelled.');
    error.name = 'AbortError';
    return error;
  }

  function throwIfAborted(signal) {
    if (signal && signal.aborted) throw createAbortError();
  }

  function oneLine(value) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function displayText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return oneLine(value).slice(0, maxLength || 200);
  }

  function displayPath(value) {
    if (typeof value !== 'string') return '(invalid manifest entry)';
    const text = displayText(value, 200);
    return text || '(empty path)';
  }

  function humanizeId(id) {
    return String(id).split(/[-_]/).filter(Boolean).map(function (word) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ');
  }

  function normalizeSide(side) {
    if (side === undefined || side === null) return 'client';
    if (side === 'client' || side === 'server') return side;
    throw new ConversionError('Side must be "client" or "server".');
  }

  function safeRelativePath(input) {
    if (typeof input !== 'string' || input.trim() === '') {
      throw new Error('Path is missing.');
    }
    if (/[\u0000-\u001f\u007f]/.test(input)) {
      throw new Error('Path contains unsupported characters.');
    }
    const normalized = input.replace(/\\/g, '/');
    if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
      throw new Error('Path must stay inside the pack folder.');
    }
    const parts = normalized.split('/');
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i] === '' || parts[i] === '.' || parts[i] === '..') {
        throw new Error('Path must stay inside the pack folder.');
      }
    }
    return parts.join('/');
  }

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const exponent = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
    const amount = value / Math.pow(1024, exponent);
    const digits = exponent === 0 ? 0 : (amount >= 100 ? 0 : (amount >= 10 ? 1 : 2));
    return amount.toFixed(digits).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1') + ' ' + units[exponent];
  }

  function countOverrideEntries(zip) {
    const counts = { common: 0, client: 0, server: 0 };
    const layers = [['overrides/', 'common'], ['client-overrides/', 'client'], ['server-overrides/', 'server']];
    const names = Object.keys(zip.files);
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i];
      const entry = zip.files[name];
      if (entry.dir || name.endsWith('/')) continue;
      for (let j = 0; j < layers.length; j += 1) {
        const prefix = layers[j][0];
        if (name.startsWith(prefix) && name.length > prefix.length) {
          counts[layers[j][1]] += 1;
          break;
        }
      }
    }
    return counts;
  }

  function buildPackMeta(index, zip) {
    if (!index || typeof index !== 'object' || Array.isArray(index)) {
      throw new ConversionError('The pack manifest is not valid.');
    }
    if (index.formatVersion !== 1) {
      throw new ConversionError('Unsupported pack format version. Only format version 1 is supported.');
    }
    if (index.game !== 'minecraft') {
      throw new ConversionError('This converter only supports Minecraft packs.');
    }
    if (!Array.isArray(index.files)) {
      throw new ConversionError('The pack manifest has no files list.');
    }

    const dependencies = (index.dependencies && typeof index.dependencies === 'object' && !Array.isArray(index.dependencies))
      ? index.dependencies
      : {};
    const loaders = Object.keys(dependencies).filter(function (id) {
      return id !== 'minecraft' && (typeof dependencies[id] === 'string' || typeof dependencies[id] === 'number');
    }).map(function (id) {
      return {
        id: id,
        label: LOADER_LABELS[id] || humanizeId(id),
        version: String(dependencies[id]).trim()
      };
    }).filter(function (loader) { return loader.version !== ''; });

    const rawMinecraft = dependencies.minecraft;
    const minecraft = (typeof rawMinecraft === 'string' || typeof rawMinecraft === 'number') ? String(rawMinecraft).trim() : '';
    const name = (typeof index.name === 'string' && index.name.trim()) ? index.name.trim() : 'Unnamed Modrinth pack';
    const versionId = (typeof index.versionId === 'string' || typeof index.versionId === 'number') ? String(index.versionId).trim() : '';
    const summary = typeof index.summary === 'string' ? index.summary.trim() : '';

    let totalSize = 0;
    for (let i = 0; i < index.files.length; i += 1) {
      const file = index.files[i];
      if (file && typeof file === 'object' && Number.isFinite(file.fileSize) && file.fileSize > 0) {
        totalSize += file.fileSize;
      }
    }

    return {
      name: name,
      versionId: versionId,
      summary: summary,
      minecraft: minecraft,
      loaders: loaders,
      dependencies: dependencies,
      fileCount: index.files.length,
      totalSize: totalSize,
      overrideCounts: countOverrideEntries(zip)
    };
  }

  async function openMrpack(input) {
    let zip;
    try {
      zip = await JSZip.loadAsync(input);
    } catch (error) {
      throw new ConversionError('This file is not a valid ZIP archive. Choose a Modrinth .mrpack file.');
    }

    const entry = zip.file('modrinth.index.json');
    if (!entry) {
      throw new ConversionError('modrinth.index.json is missing. This is not a Modrinth pack.');
    }

    let index;
    try {
      const raw = await entry.async('uint8array');
      if (raw.byteLength > MAX_INDEX_BYTES) throw new Error('Manifest is too large.');
      let text = new TextDecoder('utf-8').decode(raw);
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
      index = JSON.parse(text);
    } catch (error) {
      throw new ConversionError('The pack manifest (modrinth.index.json) is not valid JSON.');
    }

    const pack = buildPackMeta(index, zip);
    return { zip: zip, index: index, pack: pack };
  }

  function getEnvValue(file, side) {
    if (!file || typeof file !== 'object' || !file.env || typeof file.env !== 'object') return 'required';
    const value = file.env[side];
    return typeof value === 'string' ? value.toLowerCase() : 'required';
  }

  function buildPlan(session, side, includeOptional) {
    const included = [];
    let skippedUnsupported = 0;
    let skippedOptional = 0;
    let optionalIncluded = 0;
    const files = Array.isArray(session.index.files) ? session.index.files : [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const env = getEnvValue(file, side);
      if (env === 'unsupported') {
        skippedUnsupported += 1;
        continue;
      }
      if (env === 'optional') {
        if (!includeOptional) {
          skippedOptional += 1;
          continue;
        }
        optionalIncluded += 1;
      }
      included.push(file);
    }

    return {
      included: included,
      skippedUnsupported: skippedUnsupported,
      skippedOptional: skippedOptional,
      optionalIncluded: optionalIncluded
    };
  }

  function collectOverrideEntries(session, side) {
    const prefixes = ['overrides/', side + '-overrides/'];
    const entries = [];
    for (let i = 0; i < prefixes.length; i += 1) {
      const prefix = prefixes[i];
      const names = Object.keys(session.zip.files).filter(function (name) {
        const entry = session.zip.files[name];
        return !entry.dir && !name.endsWith('/') && name.startsWith(prefix) && name.length > prefix.length;
      }).sort();
      for (let j = 0; j < names.length; j += 1) {
        const name = names[j];
        entries.push({
          name: name,
          relative: name.slice(prefix.length),
          entry: session.zip.files[name]
        });
      }
    }
    return entries;
  }

  function summarizeTarget(session, options) {
    if (!session || !session.index || !session.pack) {
      throw new ConversionError('No pack is loaded.');
    }
    options = options || {};
    const side = normalizeSide(options.side);
    const includeOptional = options.includeOptional !== false;
    const plan = buildPlan(session, side, includeOptional);
    let totalBytes = 0;
    for (let i = 0; i < plan.included.length; i += 1) {
      const file = plan.included[i];
      if (file && typeof file === 'object' && Number.isFinite(file.fileSize) && file.fileSize > 0) {
        totalBytes += file.fileSize;
      }
    }
    const counts = session.pack.overrideCounts;
    const overrideCount = counts.common + (side === 'server' ? counts.server : counts.client);
    return {
      side: side,
      includeOptional: includeOptional,
      fileCount: plan.included.length,
      skippedUnsupported: plan.skippedUnsupported,
      skippedOptional: plan.skippedOptional,
      optionalIncluded: plan.optionalIncluded,
      overrideCount: overrideCount,
      totalBytes: totalBytes
    };
  }

  function prepareHashChecks(hashes) {
    if (!hashes || typeof hashes !== 'object') {
      throw new Error('Manifest has no hashes for this file.');
    }
    const specs = [
      ['sha512', 'SHA-512', 'SHA-512', 128],
      ['sha1', 'SHA-1', 'SHA-1', 40]
    ];
    const checks = [];
    for (let i = 0; i < specs.length; i += 1) {
      const spec = specs[i];
      const raw = hashes[spec[0]];
      if (typeof raw !== 'string' || raw.trim() === '') continue;
      const expected = raw.trim().toLowerCase();
      if (expected.length !== spec[3] || !/^[0-9a-f]+$/.test(expected)) {
        throw new Error('Manifest has an invalid ' + spec[1] + ' hash.');
      }
      checks.push({ label: spec[1], webAlg: spec[2], expected: expected });
    }
    if (checks.length === 0) {
      throw new Error('Manifest has no SHA-512 or SHA-1 hash for this file.');
    }
    const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (!webCrypto || !webCrypto.subtle || typeof webCrypto.subtle.digest !== 'function') {
      throw new Error('Hash checks are not available here. Open the tool on localhost or HTTPS.');
    }
    return checks;
  }

  async function digestHex(algorithm, bytes) {
    const digest = await globalThis.crypto.subtle.digest(algorithm, bytes);
    const view = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < view.length; i += 1) {
      hex += view[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function validateDownloadUrl(raw) {
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw new Error('Invalid download URL.');
    }
    let url;
    try {
      url = new URL(raw);
    } catch (error) {
      throw new Error('Invalid download URL.');
    }
    if (url.protocol !== 'https:') {
      throw new Error('Download URL is not HTTPS.');
    }
    if (url.username || url.password) {
      throw new Error('Download URL is not allowed.');
    }
    return url.href;
  }

  async function fetchAndVerify(url, checks, fetchImpl, signal, timeoutMs) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = function () { controller.abort(); };

    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        throw createAbortError();
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const response = await fetchImpl(url, { signal: controller.signal, redirect: 'follow' });
      if (!response || !response.ok) {
        const status = response && response.status ? 'HTTP ' + response.status : 'Request failed';
        throw new Error(status);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      for (let i = 0; i < checks.length; i += 1) {
        const actual = await digestHex(checks[i].webAlg, bytes);
        if (actual !== checks[i].expected) {
          throw new Error(checks[i].label + ' hash does not match.');
        }
      }
      return bytes;
    } catch (error) {
      if (signal && signal.aborted) throw createAbortError();
      if (timedOut) throw new Error('Download timed out.');
      if (error instanceof TypeError || (error && error.name === 'NetworkError')) {
        throw new Error('Download failed. The host may block browser requests, or the network is offline.');
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  async function mapWithConcurrency(items, limit, worker, signal) {
    const results = new Array(items.length);
    let next = 0;

    async function run() {
      while (true) {
        throwIfAborted(signal);
        const current = next;
        next += 1;
        if (current >= items.length) return;
        results[current] = await worker(items[current], current);
      }
    }

    const workers = [];
    const count = Math.min(limit, items.length);
    for (let i = 0; i < count; i += 1) workers.push(run());
    await Promise.all(workers);
    return results;
  }

  async function downloadOne(file, context) {
    if (!file || typeof file !== 'object') {
      return { ok: false, path: '(invalid manifest entry)', reason: 'Manifest entry is not valid.', tried: [] };
    }

    let path;
    try {
      path = safeRelativePath(file.path);
    } catch (error) {
      return { ok: false, path: displayPath(file.path), reason: error.message, tried: [] };
    }

    let checks;
    try {
      checks = prepareHashChecks(file.hashes);
    } catch (error) {
      return { ok: false, path: path, reason: error.message, tried: [] };
    }

    const rawDownloads = Array.isArray(file.downloads) ? file.downloads : [];
    if (rawDownloads.length === 0) {
      return { ok: false, path: path, reason: 'No download URL is listed in the manifest.', tried: [] };
    }

    const tried = [];
    let reason = 'No usable download URL was listed in the manifest.';
    for (let i = 0; i < rawDownloads.length; i += 1) {
      throwIfAborted(context.signal);
      const rawUrl = rawDownloads[i];
      tried.push(displayText(rawUrl, 500) || '(invalid URL)');

      let url;
      try {
        url = validateDownloadUrl(rawUrl);
      } catch (error) {
        reason = error.message;
        continue;
      }

      try {
        const bytes = await fetchAndVerify(url, checks, context.fetchImpl, context.signal, context.timeoutMs);
        return { ok: true, path: path, bytes: bytes, url: url };
      } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        reason = (error && error.message) ? error.message : 'Download failed.';
      }
    }

    return { ok: false, path: path, reason: reason, tried: tried };
  }

  function plural(count, singular, pluralForm) {
    return count === 1 ? singular : pluralForm;
  }

  function buildReadme(meta, report) {
    const name = oneLine(meta.name) || 'Modrinth pack';
    const sideLabel = report.side === 'server' ? 'Server' : 'Client';
    const lines = [];
    lines.push(name);
    if (meta.versionId) lines.push('Version ' + oneLine(meta.versionId));
    lines.push('Converted from a Modrinth .mrpack file.');
    lines.push('');
    lines.push('Target: ' + sideLabel);
    lines.push('Minecraft: ' + (oneLine(meta.minecraft) || 'not listed in the pack'));
    if (meta.loaders.length === 0) {
      lines.push('Loader: not listed in the pack');
    } else {
      for (let i = 0; i < meta.loaders.length; i += 1) {
        const loader = meta.loaders[i];
        lines.push('Loader: ' + oneLine(loader.label) + ' ' + (oneLine(loader.version) || '(version not listed)'));
      }
    }
    lines.push('');
    lines.push('HOW TO INSTALL');
    lines.push('1. Install Minecraft and the mod loader shown above.');
    if (report.side === 'server') lines.push('2. Open your Minecraft server folder.');
    else lines.push('2. Open your Minecraft game folder (usually .minecraft).');
    lines.push('3. Copy all files and folders from this ZIP into that folder. Replace files if asked.');
    lines.push('4. Do not copy README-INSTALL.txt or FAILED_DOWNLOADS.txt into the game folder.');
    lines.push('5. Start the game or server.');
    lines.push('');
    lines.push('NOTES');
    lines.push('- This ZIP does not install Java, Minecraft, or the mod loader.');
    lines.push(report.includeOptional
      ? '- Optional files from the pack were included.'
      : '- Optional files from the pack were not included.');
    lines.push('- ' + report.downloaded + ' pack ' + plural(report.downloaded, 'file', 'files') + ' downloaded and checked against the manifest hashes.');
    lines.push('- ' + report.overridesAdded + ' override ' + plural(report.overridesAdded, 'file', 'files') + ' copied into the ZIP. Overrides replace files with the same path.');
    if (report.failed.length > 0) {
      lines.push('- ' + report.failed.length + ' ' + plural(report.failed.length, 'file', 'files') + ' could not be added. See FAILED_DOWNLOADS.txt.');
    } else {
      lines.push('- All listed files were added.');
    }
    lines.push('');
    lines.push('This ZIP is a normal file pack. It does not install a launcher or a server by itself.');
    return lines.join('\r\n');
  }

  function buildFailureReport(meta, report) {
    const sideLabel = report.side === 'server' ? 'Server' : 'Client';
    const lines = [];
    lines.push('FILES THAT COULD NOT BE ADDED');
    lines.push('');
    lines.push('Pack: ' + (oneLine(meta.name) || 'Modrinth pack'));
    lines.push('Target: ' + sideLabel);
    lines.push('');
    for (let i = 0; i < report.failed.length; i += 1) {
      const failure = report.failed[i];
      lines.push((i + 1) + '. ' + (oneLine(failure.path) || '(unknown path)'));
      lines.push('   Reason: ' + (oneLine(failure.reason) || 'Unknown error'));
      if (Array.isArray(failure.tried) && failure.tried.length > 0) {
        lines.push('   Tried:');
        for (let j = 0; j < failure.tried.length; j += 1) {
          lines.push('   - ' + oneLine(failure.tried[j]));
        }
      }
      lines.push('');
    }
    return lines.join('\r\n');
  }

  function sanitizeFileNamePart(value) {
    return String(value == null ? '' : value)
      .replace(/\.mrpack$/i, '')
      .replace(/\.zip$/i, '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-. ]+|[-. ]+$/g, '')
      .slice(0, 80)
      .replace(/^[-. ]+|[-. ]+$/g, '');
  }

  function makeZipFileName(sourceName, meta, side) {
    let base = sanitizeFileNamePart(sourceName);
    if (!base) base = sanitizeFileNamePart(meta.name);
    if (!base && meta.versionId) base = sanitizeFileNamePart(meta.name + '-' + meta.versionId);
    if (!base) base = 'modpack';
    return base + '-' + side + '.zip';
  }

  async function convertMrpack(options) {
    options = options || {};
    const session = options.session;
    if (!session || !session.index || !session.zip || !session.pack) {
      throw new ConversionError('No pack is loaded.');
    }

    const side = normalizeSide(options.side);
    const includeOptional = options.includeOptional !== false;
    const signal = options.signal || null;
    throwIfAborted(signal);

    const fetchImpl = typeof options.fetchImpl === 'function'
      ? options.fetchImpl
      : (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
    if (!fetchImpl) {
      throw new ConversionError('This browser does not support file downloads. Use a current browser.');
    }

    const outputType = options.outputType || 'uint8array';
    const concurrency = Math.min(8, Math.max(1, Math.trunc(Number(options.concurrency) || DEFAULT_CONCURRENCY)));
    const timeoutMs = (Number.isFinite(options.timeoutMs) && options.timeoutMs > 0)
      ? options.timeoutMs
      : DOWNLOAD_TIMEOUT_MS;
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

    const plan = buildPlan(session, side, includeOptional);
    const overrideEntries = collectOverrideEntries(session, side);
    const downloadsTotal = plan.included.length;
    const overridesTotal = overrideEntries.length;
    const totalUnits = downloadsTotal + overridesTotal + 1;
    const bytesTotal = plan.included.reduce(function (sum, file) {
      return sum + (file && typeof file === 'object' && Number.isFinite(file.fileSize) && file.fileSize > 0 ? file.fileSize : 0);
    }, 0);

    let downloadsDone = 0;
    let overridesDone = 0;
    let completedUnits = 0;
    let bytesDownloaded = 0;

    function reportProgress(extra) {
      if (!onProgress) return;
      onProgress(Object.assign({
        completed: completedUnits,
        total: totalUnits,
        path: '',
        downloadsDone: downloadsDone,
        downloadsTotal: downloadsTotal,
        overridesDone: overridesDone,
        overridesTotal: overridesTotal,
        bytesDownloaded: bytesDownloaded,
        bytesTotal: bytesTotal
      }, extra || {}));
    }

    reportProgress({ phase: 'prepare', path: '' });

    const downloadResults = await mapWithConcurrency(plan.included, concurrency, async function (file) {
      const result = await downloadOne(file, {
        fetchImpl: fetchImpl,
        signal: signal,
        timeoutMs: timeoutMs
      });
      downloadsDone += 1;
      completedUnits += 1;
      if (result.ok) bytesDownloaded += result.bytes.byteLength;
      reportProgress({ phase: 'download', path: result.path });
      return result;
    }, signal);

    const output = new JSZip();
    const failures = [];
    let downloaded = 0;

    for (let i = 0; i < downloadResults.length; i += 1) {
      const result = downloadResults[i];
      if (result.ok) {
        output.file(result.path, result.bytes, { binary: true, compression: 'STORE' });
        downloaded += 1;
      } else {
        failures.push({ path: result.path, reason: result.reason, tried: result.tried || [] });
      }
    }

    let overridesAdded = 0;
    for (let i = 0; i < overrideEntries.length; i += 1) {
      throwIfAborted(signal);
      const item = overrideEntries[i];
      let relativePath = null;
      try {
        relativePath = safeRelativePath(item.relative);
      } catch (error) {
        failures.push({ path: displayPath(item.relative), reason: error.message, tried: [] });
      }

      if (relativePath) {
        try {
          const data = await item.entry.async('uint8array');
          output.file(relativePath, data, { binary: true, compression: 'STORE' });
          overridesAdded += 1;
        } catch (error) {
          failures.push({ path: relativePath, reason: 'Could not read this override file from the pack.', tried: [] });
        }
      }

      overridesDone += 1;
      completedUnits += 1;
      reportProgress({ phase: 'overrides', path: relativePath || item.name });
    }

    const report = {
      side: side,
      includeOptional: includeOptional,
      downloaded: downloaded,
      failed: failures,
      skippedUnsupported: plan.skippedUnsupported,
      skippedOptional: plan.skippedOptional,
      optionalIncluded: plan.optionalIncluded,
      overridesAdded: overridesAdded,
      bytesDownloaded: bytesDownloaded,
      bytesTotal: bytesTotal,
      pack: session.pack
    };

    output.file('README-INSTALL.txt', buildReadme(session.pack, report), { binary: false, compression: 'STORE' });
    if (failures.length > 0) {
      output.file('FAILED_DOWNLOADS.txt', buildFailureReport(session.pack, report), { binary: false, compression: 'STORE' });
    }

    throwIfAborted(signal);
    const baseUnits = completedUnits;
    reportProgress({ phase: 'pack', path: '' });
    const archive = await output.generateAsync({
      type: outputType,
      compression: 'STORE'
    }, function (metadata) {
      const fraction = Math.max(0, Math.min(1, metadata.percent / 100));
      completedUnits = baseUnits + fraction;
      reportProgress({ phase: 'pack', path: '' });
    });

    throwIfAborted(signal);
    completedUnits = totalUnits;
    reportProgress({ phase: 'done', path: '' });

    return {
      archive: archive,
      fileName: makeZipFileName(options.fileName, session.pack, side),
      report: report
    };
  }

  return {
    ConversionError: ConversionError,
    openMrpack: openMrpack,
    summarizeTarget: summarizeTarget,
    convertMrpack: convertMrpack,
    safeRelativePath: safeRelativePath,
    formatBytes: formatBytes
  };
});
