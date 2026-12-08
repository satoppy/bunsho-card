'use strict';

(() => {
  const $ = (selector) => document.querySelector(selector);
  const topic = $('#topic');
  const preview = $('#preview');
  const mat = $('#preview-mat');
  const copy = $('#copy');
  const download = $('#download');
  const status = $('#status');
  const stampPanel = $('#stamp-panel');
  const stampStatus = $('#stamp-status');
  const stampButtons = Array.from(document.querySelectorAll('.stamp-button'));
  const stampSeries = Array.from(document.querySelectorAll('.stamp-series'));
  const stampSeriesPicker = $('#stamp-series-picker');
  const stampSeriesSelect = $('#stamp-series-select');
  const stampPromises = new Map();
  const stampBlobs = new Map();
  const stampRetry = $('#stamp-retry');
  const labels = Object.fromEntries(Array.from(document.querySelectorAll('.background-choice'), choice => [
    choice.querySelector('input').value,
    choice.querySelector('.background-card > span').textContent.trim()
  ]));
  const backgroundKinds = Object.keys(labels);
  const backgroundColors = {
    cloud: '#576b97',
    nap: '#576b97',
    reading: '#576b97',
    pinkCloud: '#885f73',
    pinkNap: '#885f73',
    pinkReading: '#885f73',
    grayCloud: '#68635f',
    grayNap: '#68635f',
    grayReading: '#68635f',
    sakura: '#795966',
    paper: '#52685a',
    sky: '#486b84',
    stars: '#655579',
    lemon: '#786538',
    cafe: '#755f50',
    flowers: '#586d58',
    sea: '#466e73',
    letter: '#75617d',
    chalkboard: '#f5f6ed',
    softChalk: '#fffdf2',
    colorfulChalk: '#fffdf2',
    japanese: '#655d63',
    washiMaple: '#4f706e',
    washiFlowers: '#825f68',
    landscape: '#395768',
    sunsetSea: '#755960',
    sunlitForest: '#435f4b'
  };
  const backgroundBoxes = {
    cloud: { x:535,y:254,width:770,height:268 },
    nap: { x:520,y:254,width:740,height:268 },
    reading: { x:520,y:254,width:740,height:268 },
    pinkCloud: { x:535,y:254,width:770,height:268 },
    pinkNap: { x:520,y:254,width:740,height:268 },
    pinkReading: { x:520,y:254,width:740,height:268 },
    grayCloud: { x:535,y:254,width:770,height:268 },
    grayNap: { x:520,y:254,width:740,height:268 },
    grayReading: { x:520,y:254,width:740,height:268 },
    chalkboard: { x:600,y:270,width:820,height:300 },
    softChalk: { x:600,y:270,width:800,height:300 },
    colorfulChalk: { x:600,y:270,width:780,height:300 },
    japanese: { x:600,y:270,width:820,height:300 },
    washiMaple: { x:600,y:290,width:740,height:260 },
    washiFlowers: { x:600,y:290,width:740,height:260 },
    landscape: { x:600,y:250,width:820,height:260 },
    sunsetSea: { x:600,y:250,width:820,height:260 },
    sunlitForest: { x:600,y:270,width:720,height:280 }
  };
  const MAX_CHARACTERS = 200;
  const MAX_LINES = 10;
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;
  const characters = (text) => segmenter
    ? Array.from(segmenter.segment(text), (item) => item.segment) : Array.from(text);
  const state = { background: 'cloud', fallback: false, revision: 0, composing: false, blob: null, url: null };
  const backgroundPromises = new Map();
  const backgroundImages = new Map();
  let timer = null;
  let copyBusy = false;
  let fontFailed = false;
  let presetPreloadStarted = false;
  const downloadURLs = new Set();
  const canvas = document.createElement('canvas');
  canvas.width = 1032;
  canvas.height = 516;
  const ctx = canvas.getContext('2d');
  // Keep the existing 1200 x 600 design coordinates while scaling the entire output.
  if (ctx) ctx.scale(canvas.width / 1200, canvas.height / 600);
  const copyAvailable = window.isSecureContext && navigator.clipboard?.write && window.ClipboardItem;

  const feedbackAnimations = new Map();

  function fadeFeedback(element, fadeIn) {
    feedbackAnimations.get(element)?.cancel();
    feedbackAnimations.delete(element);
    if (!fadeIn || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = element.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 260, easing: 'ease-in-out', fill: 'forwards' });
    feedbackAnimations.set(element, animation);
    animation.onfinish = () => {
      if (feedbackAnimations.get(element) !== animation) return;
      animation.cancel();
      feedbackAnimations.delete(element);
    };
  }

  function message(text, error = false, kind = '') {
    status.textContent = text;
    status.dataset.error = String(error);
    status.dataset.kind = kind;
    fadeFeedback(status, !!text && !error && (kind === 'copy-success' || kind === 'download-start'));
  }

  function updateButtons() {
    download.disabled = !state.blob;
    copy.disabled = !state.blob || !copyAvailable;
    copy.setAttribute('aria-disabled', String(copy.disabled || copyBusy));
    stampSeriesSelect.disabled = copyBusy;
    stampButtons.forEach((button) => {
      button.disabled = !copyAvailable || !stampBlobs.has(button.querySelector('img').getAttribute('src'));
      button.setAttribute('aria-disabled', String(button.disabled || copyBusy));
    });
  }

  function family() {
    return state.fallback ? '"Yu Gothic", Meiryo, sans-serif'
      : '"Zen Maru Gothic", "Yu Gothic", Meiryo, sans-serif';
  }

  function withTimeout(promise, timeout, kind) {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => reject(Object.assign(new Error(kind), { kind })), timeout);
      promise.then(resolve, (error) => reject(Object.assign(error, { kind })))
        .finally(() => clearTimeout(timeoutId));
    });
  }

  // Only background IDs and preset IDs leave the browser. Typed text and PNGs stay local.
  const apiRequests = new Set();
  async function loadProtectedBackground(kind) {
    const controller = new AbortController();
    apiRequests.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('api.php', {
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Odai-Request': 'content' },
        body: JSON.stringify({ kind })
      });
      if (!response.ok) throw new Error('Background unavailable');
      const blob = await response.blob();
      if (blob.type !== 'image/png') throw new Error('Invalid background format');
      return await new Promise((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
        image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Background decode failed')); };
        image.src = url;
      });
    } finally { clearTimeout(timeout); apiRequests.delete(controller); }
  }
  window.addEventListener('pagehide', () => apiRequests.forEach(controller => controller.abort()));

  function loadBackground(kind) {
    if (!backgroundPromises.has(kind)) {
      const promise = withTimeout(loadProtectedBackground(kind), 10000, 'background').then((image) => {
        backgroundImages.set(kind, image);
        drawThumbnail(kind, image);
        return image;
      }).catch((error) => { backgroundPromises.delete(kind); throw error; });
      backgroundPromises.set(kind, promise);
    }
    return backgroundPromises.get(kind);
  }

  async function loadFonts(text) {
    if (state.fallback || !text) return;
    if (!document.fonts) throw Object.assign(new Error('Font API unavailable'), { kind: 'font' });
    // Load the subsets needed by the current text before rendering the saved PNG.
    const faces = await withTimeout(document.fonts.load('500 53px "Zen Maru Gothic"', text + '文'), 10000, 'font');
    if (!faces.length) {
      throw Object.assign(new Error('Font stylesheet unavailable'), { kind: 'font' });
    }
  }

  function drawThumbnail(kind, image) {
    const thumbnail = $('#thumb-' + kind);
    const target = thumbnail.getContext('2d');
    if (!target) return;
    target.clearRect(0, 0, thumbnail.width, thumbnail.height);
    target.drawImage(image, 0, 0, thumbnail.width, thumbnail.height);
  }

  const noStart = /^[、。，．！？!?：；:;）)］\]｝}〉》」』】〕〗〙〛ー〜…ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヶヵ]/u;
  const noEnd = /^[（(［\[｛{〈《「『【〔〖〘〚]/u;
  function wrap(text, size, width) {
    ctx.font = `500 ${size}px ${family()}`;
    const lines = [];
    for (const paragraph of text.split('\n')) {
      const tokens = characters(paragraph.replace(/\t/g, '  '));
      if (!tokens.length) { lines.push(''); continue; }
      let start = 0;
      while (start < tokens.length) {
        let end = start;
        let line = '';
        while (end < tokens.length && ctx.measureText(line + tokens[end]).width <= width) {
          line += tokens[end++];
        }
        if (end === start) return null;
        // Move a small cluster together so Japanese punctuation rarely starts a line.
        if (end < tokens.length) {
          let candidate = end;
          while (candidate > start + 1 && (noStart.test(tokens[candidate]) || noEnd.test(tokens[candidate-1]))) candidate--;
          if (!noStart.test(tokens[candidate]) && !noEnd.test(tokens[candidate-1])) end = candidate;
        }
        lines.push(tokens.slice(start,end).join(''));
        start = end;
      }
    }
    return lines;
  }

  function compose(text, kind) {
    ctx.clearRect(0, 0, 1200, 600);
    ctx.drawImage(backgroundImages.get(kind), 0, 0, 1200, 600);
    if (!text) return true;
    const box = backgroundBoxes[kind] || { x:600,y:282,width:880,height:338 };
    for (let size=53; size>=18; size--) {
      const lines = wrap(text,size,box.width);
      const lineHeight = size * 1.45;
      if (!lines || lines.length * lineHeight > box.height) continue;
      ctx.fillStyle = backgroundColors[kind];
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const top = box.y - (lines.length-1)*lineHeight/2;
      lines.forEach((line,index) => ctx.fillText(line,box.x,top+index*lineHeight));
      return true;
    }
    return false;
  }

  function validate(text) {
    const count = characters(text).length;
    $('#counter').textContent = `${count} / ${MAX_CHARACTERS}`;
    let error = '';
    if (count > MAX_CHARACTERS) error = '200文字以内におさめてね。';
    else if (text.split('\n').length > MAX_LINES) error = '改行を少し減らして、10行以内におさめてね。';
    $('#input-error').textContent = error;
    topic.setAttribute('aria-invalid', String(!!error));
    return error;
  }

  function invalidate() {
    state.revision++;
    state.blob = null;
    updateButtons();
    mat.setAttribute('aria-busy','true');
    $('#recovery').hidden = true;
    message('');
    return state.revision;
  }

  async function render(revision) {
    if (!ctx || revision !== state.revision) return;
    const text = topic.value.replace(/\r\n?/g,'\n');
    const kind = state.background;
    const validation = validate(text);
    let valid = !validation && !!text.trim();
    try {
      await Promise.all([loadFonts(valid ? text : ''), loadBackground(kind)]);
      if (revision !== state.revision) return;
      fontFailed = false;
      if (!compose(valid ? text : '',kind)) {
        valid = false;
        $('#input-error').textContent = '文字がおさまりません。少し短くするか、改行を減らしてね。';
        topic.setAttribute('aria-invalid','true');
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve,'image/png'));
      if (revision !== state.revision) return;
      if (!blob) throw new Error('PNG export failed');
      const newURL = URL.createObjectURL(blob);
      const ready = new Image();
      ready.src = newURL;
      try { await ready.decode(); } catch (error) { URL.revokeObjectURL(newURL); throw error; }
      if (revision !== state.revision) { URL.revokeObjectURL(newURL); return; }
      const oldURL = state.url;
      state.url = newURL;
      preview.src = newURL;
      preview.alt = valid ? `「${labels[kind]}」の背景に「${text}」と書かれたカード` : `${labels[kind]}の背景。文章を入力するとカードを作れます。`;
      preview.hidden = false;
      $('#preview-placeholder').hidden = true;
      if (oldURL) URL.revokeObjectURL(oldURL);
      state.blob = valid ? blob : null;
      mat.setAttribute('aria-busy','false');
      updateButtons();
      if (!text.trim()) message('文章を入力すると、カードを保存できます。');
      else if (state.fallback) message('標準フォントで作成しています。');
      if (!presetPreloadStarted) setTimeout(preloadPresetTopics, 0);
    } catch (error) {
      if (revision !== state.revision) return;
      mat.setAttribute('aria-busy','false');
      state.blob = null;
      updateButtons();
      preview.hidden = true;
      $('#preview-placeholder').hidden = false;
      $('#preview-placeholder').textContent = '画像を準備できませんでした';
      const fontError = error.kind === 'font';
      fontFailed = fontError;
      message(fontError ? 'フォントを読み込めませんでした。再試行するか、標準フォントで作成できます。'
        : error.kind === 'background' ? '背景を読み込めませんでした。再試行するか、ほかの背景を選んでね。'
        : '画像を作成できませんでした。もう一度お試しください。',true);
      $('#recovery').hidden = false;
      $('#fallback').hidden = !fontError;
    }
  }

  function schedule(immediate = false) {
    clearTimeout(timer);
    validate(topic.value);
    const revision = invalidate();
    if (state.composing) return;
    if (immediate) render(revision);
    else timer = setTimeout(() => render(revision),120);
  }

  topic.addEventListener('compositionstart', () => { state.composing = true; invalidate(); });
  topic.addEventListener('compositionend', () => { state.composing = false; schedule(); });
  topic.addEventListener('input', () => schedule());
  const presetSlots = new Map(['daily', 'seasonal'].map(mode => [mode, { queue: [], pending: null, filling: null }]));
  const PRESET_PREFETCH_COUNT = 10;
  const usedTopics = new Map();
  const presetButtons = Array.from(document.querySelectorAll('[data-preset]'));
  let topicEditVersion = 0;
  let presetBusy = false;
  topic.addEventListener('input', () => { topicEditVersion++; });
  topic.addEventListener('compositionstart', () => { topicEditVersion++; });

  function rememberPreset(entry) {
    if (entry.reset || !usedTopics.has(entry.key)) usedTopics.set(entry.key, new Set());
    usedTopics.get(entry.key).add(entry.id);
  }

  function warmPresetFont(text) {
    if (state.fallback || !document.fonts) return;
    withTimeout(document.fonts.load('500 53px "Zen Maru Gothic"', text), 10000, 'font')
      .catch(() => {}); // Rendering still checks fonts and offers recovery on failure.
  }

  function discardExpiredPresets(slot) {
    slot.queue = slot.queue.filter(entry => entry.expires > performance.now());
  }

  function reservedTopicHistory(slot) {
    const history = new Map(Array.from(usedTopics, ([key, ids]) => [key, new Set(ids)]));
    // Reserve queued IDs too, including cycle resets, without marking them as displayed.
    for (const entry of slot.queue) {
      if (entry.reset || !history.has(entry.key)) history.set(entry.key, new Set());
      history.get(entry.key).add(entry.id);
    }
    return Object.fromEntries(Array.from(history, ([key, ids]) => [key, [...ids]]));
  }

  async function fetchPresetTopic(mode) {
    const slot = presetSlots.get(mode);
    discardExpiredPresets(slot);
    if (!slot.pending) {
      slot.pending = (async () => {
        const controller = new AbortController();
        apiRequests.add(controller);
        const timer = setTimeout(() => controller.abort(), 10000);
        const started = performance.now();
        try {
          const response = await fetch('api.php', {
            method: 'POST', credentials: 'omit', cache: 'no-store', signal: controller.signal,
            headers: { 'Content-Type': 'application/json', 'X-Odai-Request': 'content' },
            body: JSON.stringify({ type: 'topic', mode, used: reservedTopicHistory(slot) })
          });
          if (!response.ok) throw new Error('Topic unavailable');
          const entry = await response.json();
          const validKey = mode === 'daily' ? entry.key === 'daily' : ['spring','summer','autumn','winter'].includes(entry.key);
          if (!validKey || !Number.isInteger(entry.id) || !Number.isInteger(entry.total) || entry.id < 0 || entry.id >= entry.total
              || typeof entry.text !== 'string' || !entry.text.trim() || entry.text.length > 2000
              || typeof entry.reset !== 'boolean' || !Number.isFinite(entry.validFor) || entry.validFor <= 0) throw new Error('Invalid topic');
          entry.expires = started + entry.validFor * 1000;
          if (entry.expires > performance.now()) {
            slot.queue.push(entry);
            warmPresetFont(entry.text);
          }
          return entry;
        } finally { clearTimeout(timer); apiRequests.delete(controller); }
      })().finally(() => { slot.pending = null; });
    }
    return slot.pending;
  }

  function prefetchTopics(mode) {
    const slot = presetSlots.get(mode);
    if (!slot.filling) {
      slot.filling = (async () => {
        discardExpiredPresets(slot);
        while (slot.queue.length < PRESET_PREFETCH_COUNT) {
          const entry = await fetchPresetTopic(mode);
          discardExpiredPresets(slot);
          if (entry.expires <= performance.now()) break;
        }
      })().finally(() => { slot.filling = null; });
    }
    return slot.filling;
  }

  function preloadPresetTopics() {
    if (presetPreloadStarted) return;
    presetPreloadStarted = true;
    for (const mode of presetSlots.keys()) prefetchTopics(mode).catch(() => {});
  }

  async function nextPreset(mode, currentText) {
    const normalize = text => text.replace(/\s+/gu, '');
    for (let attempt = 0; attempt < 3; attempt++) {
      const slot = presetSlots.get(mode);
      discardExpiredPresets(slot);
      // Wait only for the first item, never for the whole queue to fill.
      if (!slot.queue.length) await fetchPresetTopic(mode);
      discardExpiredPresets(slot);
      const entry = slot.queue.shift();
      if (!entry) continue;
      rememberPreset(entry);
      if (normalize(entry.text) !== normalize(currentText)) return entry;
    }
    throw new Error('Topic selection unavailable');
  }

  const seasonNames = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
  presetButtons.forEach(button => {
    button.addEventListener('click', async () => {
      if (state.composing || presetBusy) return;
      const editVersion = topicEditVersion;
      const currentText = topic.value;
      const mode = button.dataset.preset;
      presetBusy = true;
      presetButtons.forEach(item => { item.disabled = true; item.setAttribute('aria-busy', 'true'); });
      $('#preset-status').textContent = '質問を選んでいます…';
      try {
        const selected = await nextPreset(mode, currentText);
        // A late response must never overwrite typing or an IME composition.
        if (editVersion !== topicEditVersion || state.composing) return;
        topic.value = selected.text;
        topicEditVersion++;
        schedule(true);
        $('#preset-status').textContent = selected.key === 'daily'
          ? `日常の質問を入れました。${selected.text}` : `${seasonNames[selected.key]}の質問を入れました。${selected.text}`;
      } catch {
        if (editVersion === topicEditVersion) {
          message('質問を読み込めませんでした。もう一度ボタンを押してください。', true);
          $('#preset-status').textContent = '質問を読み込めませんでした。入力内容はそのままです。';
        }
      } finally {
        presetBusy = false;
        presetButtons.forEach(item => { item.disabled = false; item.removeAttribute('aria-busy'); });
        prefetchTopics(mode).catch(() => {});
      }
    });
  });

  const backgroundChoices = Array.from(document.querySelectorAll('.background-choice'));
  const categoryButtons = Array.from(document.querySelectorAll('.background-category'));
  const moreBackgrounds = $('#more-backgrounds');
  const BACKGROUND_PAGE_SIZE = 9;
  let activeCategory = 'default';
  let visibleBackgrounds = BACKGROUND_PAGE_SIZE;
  function categoryChoices() {
    return backgroundChoices.filter((choice) => choice.dataset.category === activeCategory);
  }
  function updateBackgroundChoices() {
    const choices = categoryChoices();
    const visibleChoices = new Set(choices.slice(0, visibleBackgrounds));
    backgroundChoices.forEach((choice) => { choice.hidden = !visibleChoices.has(choice); });
    moreBackgrounds.hidden = visibleBackgrounds >= choices.length;
    categoryButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.category === activeCategory));
    });
  }
  categoryButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.category === activeCategory) return;
      activeCategory = button.dataset.category;
      visibleBackgrounds = BACKGROUND_PAGE_SIZE;
      updateBackgroundChoices();
    });
  });
  moreBackgrounds.addEventListener('click', () => {
    const firstNewChoice = categoryChoices()[visibleBackgrounds];
    visibleBackgrounds += BACKGROUND_PAGE_SIZE;
    updateBackgroundChoices();
    firstNewChoice?.querySelector('input')?.focus();
  });
  updateBackgroundChoices();
  document.querySelectorAll('input[name="background"]').forEach((input) => {
    input.addEventListener('change', () => { state.background = input.value; schedule(true); });
  });
  $('#retry').addEventListener('click', async () => {
    if (fontFailed) {
      const retry = $('#retry');
      retry.disabled = true;
      message('フォントを読み直しています…');
      // Recreate the stylesheet so failed FontFace objects can be loaded again.
      const oldLink = $('#font-stylesheet');
      const newLink = oldLink.cloneNode();
      presetPreloadStarted = false;
      try {
        await withTimeout(new Promise((resolve,reject) => {
          newLink.onload = resolve;
          newLink.onerror = () => reject(new Error('Font stylesheet unavailable'));
          oldLink.replaceWith(newLink);
        }),10000,'font');
      } catch { /* render() presents the recoverable font error. */ }
      finally { retry.disabled = false; }
    }
    schedule(true);
  });
  $('#fallback').addEventListener('click', () => { state.fallback = true; schedule(true); });

  copy.addEventListener('click', async () => {
    if (!state.blob || !copyAvailable || copyBusy) return;
    const revision = state.revision;
    copyBusy = true; updateButtons();
    try {
      // Use the prepared blob immediately, keeping the browser's user activation.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': state.blob })]);
      markCopiedStamp();
      stampMessage('', false, true);
      if (revision === state.revision) {
        message('カードをコピーしました。', false, 'copy-success');
      }
    } catch {
      if (revision === state.revision) message('コピーできませんでした。「画像を保存」をご利用ください。',true);
    } finally { copyBusy = false; updateButtons(); }
  });

  function loadStamp(button) {
    const source = button.querySelector('img').getAttribute('src');
    if (!stampPromises.has(source)) {
      const controller = new AbortController();
      apiRequests.add(controller);
      const timeout = setTimeout(() => controller.abort(), 10000);
      const promise = fetch(source, { credentials: 'omit', signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Stamp unavailable');
          const blob = await response.blob();
          if (blob.type !== 'image/png') throw new Error('Invalid stamp format');
          stampBlobs.set(source, blob);
          updateButtons();
          return blob;
        }).catch((error) => { stampPromises.delete(source); throw error; })
        .finally(() => { clearTimeout(timeout); apiRequests.delete(controller); });
      stampPromises.set(source, promise);
    }
    return stampPromises.get(source);
  }

  function markCopiedStamp(copiedButton = null) {
    stampButtons.forEach((button, index) => {
      const copied = button === copiedButton;
      button.setAttribute('data-copied', String(copied));
      button.setAttribute('aria-label', `スタンプ${index + 1}をコピー${copied ? '（コピー済み）' : ''}`);
    });
  }

  function stampMessage(text, error = false, collapse = false) {
    stampStatus.textContent = text;
    stampStatus.dataset.error = String(error);
    stampStatus.dataset.kind = error ? '' : 'copy-success';
    if (text) stampStatus.dataset.reserve = 'true';
    else if (collapse) stampStatus.dataset.reserve = 'false';
    fadeFeedback(stampStatus, !!text && !error);
  }

  function visibleStampButtons() {
    return stampButtons.filter(button => stampSeries.some(series => !series.hidden && series.contains(button)));
  }

  let stampLoadRevision = 0;
  async function prepareStamps() {
    const revision = ++stampLoadRevision;
    stampRetry.hidden = true;
    stampMessage('');
    const results = await Promise.allSettled(visibleStampButtons().map(loadStamp));
    if (revision !== stampLoadRevision) return;
    if (results.some(result => result.status === 'rejected')) {
      stampMessage('読み込めないスタンプがあります。もう一度読み込んでください。', true);
      stampRetry.hidden = false;
    }
  }
  stampSeries.forEach((series, index) => {
    const option = document.createElement('option');
    option.value = series.id;
    option.textContent = series.querySelector('.stamp-series-title').textContent.trim();
    stampSeriesSelect.append(option);
    series.hidden = index !== 0;
  });
  stampSeriesPicker.hidden = stampSeries.length < 2;
  stampSeriesSelect.setAttribute('aria-controls', stampSeries.map(series => series.id).join(' '));
  stampSeriesSelect.addEventListener('change', async () => {
    if (copyBusy) return;
    const selected = stampSeries.find(series => series.id === stampSeriesSelect.value);
    if (!selected) return;
    stampSeries.forEach(series => { series.hidden = series !== selected; });
    stampMessage('', false, true);
    if (stampPanel.open && copyAvailable) await prepareStamps();
  });
  stampPanel.addEventListener('toggle', () => {
    if (stampPanel.open && copyAvailable && visibleStampButtons().some(button => !stampBlobs.has(button.querySelector('img').getAttribute('src')))) prepareStamps();
  });
  stampRetry.addEventListener('click', prepareStamps);
  stampButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      const blob = stampBlobs.get(button.querySelector('img').getAttribute('src'));
      if (!blob || !copyAvailable || copyBusy) return;
      copyBusy = true;
      updateButtons();
      button.setAttribute('aria-busy', 'true');
      stampMessage('');
      try {
        // Use the prepared original PNG immediately, preserving user activation.
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        markCopiedStamp(button);
        if (status.dataset.kind === 'copy-success' || status.dataset.kind === 'download-start') message('');
        stampMessage('スタンプをコピーしました。');
      } catch {
        stampMessage('スタンプをコピーできませんでした。もう一度お試しください。', true);
      } finally {
        button.removeAttribute('aria-busy');
        copyBusy = false;
        updateButtons();
      }
    });
  });

  download.addEventListener('click', () => {
    if (!state.blob) return;
    const url = URL.createObjectURL(state.blob);
    downloadURLs.add(url);
    const link = document.createElement('a');
    const now = new Date();
    const date = [now.getFullYear(),now.getMonth()+1,now.getDate()].map((n) => String(n).padStart(2,'0')).join('');
    link.href = url;
    link.download = `文章カード-${date}.png`;
    document.body.append(link); link.click(); link.remove();
    if (stampStatus.dataset.kind === 'copy-success') stampMessage('', false, true);
    message('画像の保存を開始しました。', false, 'download-start');
    setTimeout(() => { URL.revokeObjectURL(url); downloadURLs.delete(url); },60000);
  });

  if (!copyAvailable) {
    $('#output-help').textContent = 'このブラウザーでは「画像を保存」をご利用ください。';
    $('#output-help').hidden = false;
    stampMessage('このブラウザーはスタンプの画像コピーに対応していません。', true);
  }
  updateButtons();
  window.addEventListener('pagehide', () => {
    downloadURLs.forEach((url) => URL.revokeObjectURL(url));
    downloadURLs.clear();
  });
  if (!ctx) { message('このブラウザーでは画像を作成できません。別のブラウザーでお試しください。',true); return; }
  backgroundKinds.forEach((kind) => {
    const image = new Image();
    image.onload = () => { if (!backgroundImages.has(kind)) drawThumbnail(kind, image); };
    image.src = 'images/thumbnails/' + kind + '.png';
  });
  schedule(true);
})();
