(function () {
  'use strict';

  const Converter = window.MrpackConverter;
  const DROP_TITLE = 'Drop your .mrpack here';

  function byId(id) {
    return document.getElementById(id);
  }

  const els = {
    messageBox: byId('messageBox'),
    messageIcon: byId('messageIcon'),
    messageText: byId('messageText'),
    pickStage: byId('pickStage'),
    dropzone: byId('dropzone'),
    dropTitle: byId('dropTitle'),
    fileInput: byId('fileInput'),
    loadedPanel: byId('loadedPanel'),
    loadedName: byId('loadedName'),
    loadedSize: byId('loadedSize'),
    changeFileBtn: byId('changeFileBtn'),
    packName: byId('packName'),
    packVersion: byId('packVersion'),
    packSummary: byId('packSummary'),
    packMeta: byId('packMeta'),
    optionsFieldset: byId('optionsFieldset'),
    includeOptional: byId('includeOptional'),
    statFiles: byId('statFiles'),
    statOverrides: byId('statOverrides'),
    statSize: byId('statSize'),
    filesLabel: byId('filesLabel'),
    selectionHint: byId('selectionHint'),
    convertBtn: byId('convertBtn'),
    progressPanel: byId('progressPanel'),
    progressTitle: byId('progressTitle'),
    progressPercent: byId('progressPercent'),
    progressBar: byId('progressBar'),
    progressFill: byId('progressFill'),
    progressDetail: byId('progressDetail'),
    progressPath: byId('progressPath'),
    cancelBtn: byId('cancelBtn'),
    resultPanel: byId('resultPanel'),
    resultTitle: byId('resultTitle'),
    resultMessage: byId('resultMessage'),
    resultDownloaded: byId('resultDownloaded'),
    resultOverrides: byId('resultOverrides'),
    resultSkipped: byId('resultSkipped'),
    resultFailed: byId('resultFailed'),
    downloadBtn: byId('downloadBtn'),
    downloadFileName: byId('downloadFileName'),
    failureBox: byId('failureBox'),
    failureList: byId('failureList'),
    againBtn: byId('againBtn')
  };

  const state = {
    session: null,
    sourceFile: null,
    busy: false,
    controller: null,
    resultUrl: null,
    loadId: 0
  };

  let dragDepth = 0;

  // Must match the exit animation length in styles.css (--motion-exit).
  const SWAP_MS = 170;
  const reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };
  let swapTimer = null;

  function stagePanels() {
    return [els.pickStage, els.loadedPanel, els.progressPanel, els.resultPanel];
  }

  function finishLeaving() {
    if (swapTimer) {
      clearTimeout(swapTimer);
      swapTimer = null;
    }
    stagePanels().forEach(function (panel) {
      if (panel.classList.contains('stage-leave')) {
        panel.hidden = true;
        panel.classList.remove('stage-leave');
        panel.removeAttribute('aria-hidden');
        panel.inert = false;
      }
    });
  }

  // Shows one panel at a time. The old panel plays its exit animation while
  // the new panel enters, then the old panel is hidden.
  function showStage(next) {
    const panels = stagePanels();
    const current = panels.find(function (panel) {
      return !panel.hidden && !panel.classList.contains('stage-leave');
    });
    finishLeaving();
    if (current === next) {
      next.hidden = false;
      return;
    }

    if (current) {
      if (reduceMotion.matches) {
        current.hidden = true;
      } else {
        current.classList.add('stage-leave');
        current.setAttribute('aria-hidden', 'true');
        current.inert = true;
        swapTimer = setTimeout(function () {
          current.hidden = true;
          current.classList.remove('stage-leave');
          current.removeAttribute('aria-hidden');
          current.inert = false;
          swapTimer = null;
        }, SWAP_MS);
      }
    }

    panels.forEach(function (panel) {
      if (panel !== next) panel.classList.remove('stage-enter');
    });
    next.classList.remove('stage-enter');
    next.hidden = false;
    if (!reduceMotion.matches) {
      void next.offsetWidth;
      next.classList.add('stage-enter');
    }
  }

  function formatBytes(value) {
    return Converter.formatBytes(value);
  }

  function fileWord(count) {
    return count + ' ' + (count === 1 ? 'file' : 'files');
  }

  function selectedSide() {
    const checked = document.querySelector('input[name="side"]:checked');
    return checked ? checked.value : 'client';
  }

  function showMessage(tone, text) {
    els.messageBox.dataset.tone = tone;
    els.messageIcon.textContent = tone === 'error' ? '!' : 'i';
    els.messageText.textContent = text;
    els.messageBox.hidden = false;
  }

  function clearMessage() {
    els.messageBox.hidden = true;
    els.messageText.textContent = '';
  }

  function setDropLoading(loading) {
    els.dropzone.classList.toggle('is-loading', loading);
    els.dropzone.setAttribute('aria-busy', loading ? 'true' : 'false');
    els.dropTitle.textContent = loading ? 'Reading your pack…' : DROP_TITLE;
  }

  function resetResult() {
    if (state.resultUrl) {
      URL.revokeObjectURL(state.resultUrl);
      state.resultUrl = null;
    }
    els.resultPanel.classList.remove('has-warning');
    els.downloadBtn.href = '#';
    els.downloadBtn.removeAttribute('download');
    els.downloadFileName.textContent = '';
    els.failureBox.hidden = true;
    els.failureList.replaceChildren();
  }

  function resetAll() {
    if (state.busy) return;
    state.loadId += 1;
    state.session = null;
    state.sourceFile = null;
    clearMessage();
    resetResult();
    setDropLoading(false);
    showStage(els.pickStage);
    els.fileInput.value = '';
    els.optionsFieldset.disabled = false;
    els.changeFileBtn.disabled = false;
    els.convertBtn.disabled = true;
    els.dropzone.focus({ preventScroll: true });
  }

  async function loadFile(file) {
    if (state.busy) return;
    const loadId = state.loadId + 1;
    state.loadId = loadId;
    clearMessage();
    resetResult();
    state.session = null;
    state.sourceFile = null;
    showStage(els.pickStage);
    els.convertBtn.disabled = true;
    setDropLoading(true);

    try {
      const buffer = await file.arrayBuffer();
      if (loadId !== state.loadId) return;
      const session = await Converter.openMrpack(buffer);
      if (loadId !== state.loadId) return;
      state.session = session;
      state.sourceFile = file;
      renderLoaded(file, session);
    } catch (error) {
      if (loadId !== state.loadId) return;
      state.session = null;
      state.sourceFile = null;
      showStage(els.pickStage);
      els.convertBtn.disabled = true;
      showMessage('error', (error && error.message) ? error.message : 'Could not read this pack.');
    } finally {
      if (loadId === state.loadId) setDropLoading(false);
    }
  }

  function addMetaChip(text) {
    const chip = document.createElement('span');
    chip.className = 'meta-chip';
    chip.textContent = text;
    els.packMeta.append(chip);
  }

  function renderLoaded(file, session) {
    const meta = session.pack;
    showStage(els.loadedPanel);
    els.loadedName.textContent = file.name;
    els.loadedSize.textContent = formatBytes(file.size) + ' · .mrpack archive';

    els.packName.textContent = meta.name;
    els.packVersion.textContent = meta.versionId;
    els.packVersion.hidden = !meta.versionId;
    els.packSummary.textContent = meta.summary;
    els.packSummary.hidden = !meta.summary;

    els.packMeta.replaceChildren();
    addMetaChip(meta.minecraft ? 'Minecraft ' + meta.minecraft : 'Minecraft version not listed');
    if (meta.loaders.length === 0) addMetaChip('Loader not listed');
    for (let i = 0; i < meta.loaders.length; i += 1) {
      const loader = meta.loaders[i];
      addMetaChip((loader.label + ' ' + (loader.version || '')).trim());
    }

    els.optionsFieldset.disabled = false;
    els.changeFileBtn.disabled = false;
    updatePreview();
    els.convertBtn.disabled = false;
    els.packName.focus({ preventScroll: true });
  }

  function updatePreview() {
    if (!state.session) return;
    const side = selectedSide();
    const includeOptional = els.includeOptional.checked;
    const summary = Converter.summarizeTarget(state.session, {
      side: side,
      includeOptional: includeOptional
    });

    els.statFiles.textContent = String(summary.fileCount);
    els.statOverrides.textContent = String(summary.overrideCount);
    els.statSize.textContent = summary.totalBytes > 0
      ? formatBytes(summary.totalBytes)
      : (summary.fileCount > 0 ? 'Not listed' : '0 B');
    els.filesLabel.textContent = side === 'server' ? 'Server files' : 'Client files';

    const parts = [];
    const sideWord = side === 'server' ? 'server' : 'client';
    if (summary.skippedUnsupported > 0) {
      parts.push('Skipped ' + fileWord(summary.skippedUnsupported) + ' marked unsupported for the ' + sideWord + '.');
    }
    if (summary.skippedOptional > 0) {
      parts.push('Skipped ' + fileWord(summary.skippedOptional) + ' marked optional.');
    }
    if (summary.optionalIncluded > 0) {
      parts.push('Includes ' + fileWord(summary.optionalIncluded) + ' marked optional.');
    }
    if (summary.overrideCount > 0) {
      parts.push('Applies ' + fileWord(summary.overrideCount) + ' after downloads.');
    }
    els.selectionHint.textContent = parts.join(' ') || 'All listed files will be added.';
  }

  function handleProgress(event) {
    const percent = event.total > 0
      ? Math.max(0, Math.min(100, Math.round((event.completed / event.total) * 100)))
      : 0;
    els.progressFill.style.width = percent + '%';
    els.progressPercent.textContent = percent + '%';
    els.progressBar.setAttribute('aria-valuenow', String(percent));

    if (event.phase === 'download') {
      els.progressTitle.textContent = 'Downloading pack files…';
      els.progressDetail.textContent = event.downloadsDone + ' of ' + event.downloadsTotal + ' files · ' + formatBytes(event.bytesDownloaded) + ' downloaded';
      els.progressPath.textContent = event.path || ' ';
    } else if (event.phase === 'overrides') {
      els.progressTitle.textContent = 'Copying overrides…';
      els.progressDetail.textContent = event.overridesDone + ' of ' + event.overridesTotal + ' files';
      els.progressPath.textContent = event.path || ' ';
    } else if (event.phase === 'pack') {
      els.progressTitle.textContent = 'Building the ZIP…';
      els.progressDetail.textContent = 'Packing files. Keep this tab open.';
      els.progressPath.textContent = ' ';
    } else if (event.phase === 'done') {
      els.progressTitle.textContent = 'Finishing…';
      els.progressDetail.textContent = '';
      els.progressPath.textContent = ' ';
    } else {
      els.progressTitle.textContent = 'Preparing conversion…';
      els.progressDetail.textContent = '';
      els.progressPath.textContent = ' ';
    }
  }

  function setProgressZero() {
    els.progressFill.style.width = '0%';
    els.progressPercent.textContent = '0%';
    els.progressBar.setAttribute('aria-valuenow', '0');
    els.progressTitle.textContent = 'Preparing conversion…';
    els.progressDetail.textContent = '';
    els.progressPath.textContent = ' ';
  }

  async function startConversion() {
    if (!state.session || state.busy) return;
    clearMessage();
    resetResult();

    const session = state.session;
    const sourceFile = state.sourceFile;
    const side = selectedSide();
    const includeOptional = els.includeOptional.checked;
    const controller = new AbortController();

    state.busy = true;
    state.controller = controller;
    showStage(els.progressPanel);
    els.optionsFieldset.disabled = true;
    els.changeFileBtn.disabled = true;
    els.convertBtn.disabled = true;
    els.cancelBtn.disabled = false;
    els.cancelBtn.textContent = 'Cancel';
    setProgressZero();

    try {
      const result = await Converter.convertMrpack({
        session: session,
        side: side,
        includeOptional: includeOptional,
        fileName: sourceFile ? sourceFile.name : '',
        signal: controller.signal,
        onProgress: handleProgress
      });
      state.busy = false;
      state.controller = null;
      showResult(result);
    } catch (error) {
      const wasCancelled = Boolean(error && error.name === 'AbortError');
      state.busy = false;
      state.controller = null;
      showStage(els.loadedPanel);
      els.optionsFieldset.disabled = false;
      els.changeFileBtn.disabled = false;
      els.convertBtn.disabled = false;
      els.cancelBtn.disabled = false;
      els.cancelBtn.textContent = 'Cancel';
      if (wasCancelled) {
        showMessage('notice', 'Conversion cancelled. Your pack is still loaded.');
      } else {
        showMessage('error', (error && error.message) ? error.message : 'Conversion failed. Try again.');
        updatePreview();
      }
      els.convertBtn.focus({ preventScroll: true });
    }
  }

  function showResult(result) {
    const report = result.report;
    const failCount = report.failed.length;
    const blob = new Blob([result.archive], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    state.resultUrl = url;

    showStage(els.resultPanel);
    els.resultPanel.classList.toggle('has-warning', failCount > 0);
    els.resultTitle.textContent = failCount > 0
      ? 'ZIP ready, but some files are missing'
      : 'Your ZIP is ready';
    els.resultMessage.textContent = failCount > 0
      ? 'Could not add ' + fileWord(failCount) + '. Check the list before you use the pack.'
      : report.downloaded + ' pack ' + (report.downloaded === 1 ? 'file' : 'files') + ' downloaded and checked. Overrides are in place.';

    els.resultDownloaded.textContent = String(report.downloaded);
    els.resultOverrides.textContent = String(report.overridesAdded);
    els.resultSkipped.textContent = String(report.skippedUnsupported + report.skippedOptional);
    els.resultFailed.textContent = String(failCount);

    els.downloadBtn.href = url;
    els.downloadBtn.download = result.fileName;
    els.downloadFileName.textContent = result.fileName;

    els.failureBox.hidden = failCount === 0;
    els.failureList.replaceChildren();
    if (failCount > 0) {
      const shown = report.failed.slice(0, 12);
      for (let i = 0; i < shown.length; i += 1) {
        const failure = shown[i];
        const item = document.createElement('li');
        const pathEl = document.createElement('code');
        pathEl.textContent = failure.path;
        const reasonEl = document.createElement('span');
        reasonEl.textContent = failure.reason;
        item.append(pathEl, reasonEl);
        els.failureList.append(item);
      }
      if (failCount > shown.length) {
        const more = document.createElement('li');
        more.className = 'failure-more';
        more.textContent = '…and ' + (failCount - shown.length) + ' more. All are listed in FAILED_DOWNLOADS.txt inside the ZIP.';
        els.failureList.append(more);
      }
    }

    const auto = document.createElement('a');
    auto.href = url;
    auto.download = result.fileName;
    auto.hidden = true;
    document.body.appendChild(auto);
    auto.click();
    auto.remove();

    els.downloadBtn.focus({ preventScroll: false });
  }

  els.dropzone.addEventListener('click', function () {
    if (!state.busy) els.fileInput.click();
  });

  els.dropzone.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!state.busy) els.fileInput.click();
    }
  });

  els.fileInput.addEventListener('change', function () {
    const file = els.fileInput.files && els.fileInput.files[0];
    els.fileInput.value = '';
    if (file) loadFile(file);
  });

  els.dropzone.addEventListener('dragenter', function (event) {
    event.preventDefault();
    if (state.busy) return;
    dragDepth += 1;
    els.dropzone.classList.add('is-drag');
  });

  els.dropzone.addEventListener('dragover', function (event) {
    event.preventDefault();
  });

  els.dropzone.addEventListener('dragleave', function (event) {
    event.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropzone.classList.remove('is-drag');
  });

  els.dropzone.addEventListener('drop', function () {
    dragDepth = 0;
    els.dropzone.classList.remove('is-drag');
  });

  document.addEventListener('dragover', function (event) {
    if (event.dataTransfer && Array.from(event.dataTransfer.types || []).indexOf('Files') !== -1) {
      event.preventDefault();
    }
  });

  document.addEventListener('drop', function (event) {
    const files = event.dataTransfer && event.dataTransfer.files;
    if (!files || files.length === 0) return;
    event.preventDefault();
    dragDepth = 0;
    els.dropzone.classList.remove('is-drag');
    if (state.busy) return;
    loadFile(files[0]);
  });

  els.changeFileBtn.addEventListener('click', function () {
    if (!state.busy) els.fileInput.click();
  });

  els.optionsFieldset.addEventListener('change', updatePreview);
  els.convertBtn.addEventListener('click', startConversion);
  els.againBtn.addEventListener('click', resetAll);

  els.cancelBtn.addEventListener('click', function () {
    if (!state.controller) return;
    els.cancelBtn.disabled = true;
    els.cancelBtn.textContent = 'Cancelling…';
    els.progressTitle.textContent = 'Cancelling…';
    state.controller.abort();
  });

  window.addEventListener('beforeunload', function () {
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
  });
})();
