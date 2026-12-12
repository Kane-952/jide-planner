let library;
function loadOCR() {
  if (!library)
    library = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './assets/ocr/tesseract.min.js';
      script.onload = resolve;
      script.onerror = () => {
        library = null;
        script.remove();
        reject(Error('加载识别引擎失败。'));
      };
      document.head.append(script);
    });
  return library;
}

// Loading language files can outlive the view. Release workers even when startup finishes late.
export async function recognize(file, signal, onProgress) {
  let worker;
  const root = new URL('./assets/ocr/', location.href).href;
  let interrupt;
  const stopped = new Promise((_, reject) => {
    interrupt = reject;
  });
  const stop = () => interrupt(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  try {
    await Promise.race([loadOCR(), stopped]);
    signal.throwIfAborted();
    const loaded = window.Tesseract.createWorker('chi_sim+eng', 1, {
      workerPath: root + 'worker.min.js',
      corePath: root + 'tesseract-core-lstm.wasm.js',
      langPath: root,
      logger: (message) => {
        if (message.status === 'recognizing text') onProgress(Math.round(message.progress * 100));
      },
    });
    loaded.then(
      (instance) => {
        if (signal.aborted && !worker) instance.terminate();
      },
      () => {},
    );
    worker = await Promise.race([loaded, stopped]);
    signal.throwIfAborted();
    const { data } = await Promise.race([worker.recognize(file), stopped]);
    return data.text
      .replace(/(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g, '')
      .replace(/[ \t]*([，。！？]) */g, '$1')
      .trim();
  } finally {
    signal.removeEventListener('abort', stop);
    if (worker) await worker.terminate();
  }
}
