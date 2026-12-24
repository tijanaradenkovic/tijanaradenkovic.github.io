'use strict';
// No input is sent to a solver service. Only versioned dependencies and the
// site's own engine are downloaded. A fresh worker owns each Python session.
const cdn = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const sympy = 'https://files.pythonhosted.org/packages/a2/09/77d55d46fd61b4a135c444fc97158ef34a095e5681d0a6c10b75bf356191/sympy-1.14.0-py3-none-any.whl';
let iterator, paused = false, running = false;

async function archive(url, digest) {
  const response = await fetch(url, {credentials: 'omit', referrerPolicy: 'no-referrer'});
  if (!response.ok) throw Error('Download failed: ' + url);
  const bytes = await response.arrayBuffer();
  if (digest) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    if (Array.from(hash, b => b.toString(16).padStart(2,'0')).join('') !== digest) {
      throw Error('SymPy integrity check failed');
    }
  }
  return bytes;
}

async function start(request) {
  postMessage({phase:'loading'});
  importScripts(cdn + 'pyodide.js');
  const [py, wheel, engine] = await Promise.all([
    loadPyodide({indexURL:cdn}),
    archive(sympy,'e091cc3e99d2141a0ba2847328f5479b05d94a6635cb96148ccb3f34671bd8f5'),
    archive('engine.zip')
  ]);
  await py.loadPackage(['mpmath','cloudpickle']);
  postMessage({phase:'initializing'});
  py.unpackArchive(wheel,'zip');
  py.unpackArchive(engine,'zip');
  py.globals.set('request_json',JSON.stringify(request));
  iterator = py.runPython('from hamiltonian_analysis.browser_engine import stream\nstream(request_json)');
}

async function advance() {
  if (running) return;
  running = true;
  try {
    while (!paused) {
      const row = iterator.next();
      if (row.done) throw Error('The procedure ended without a result.');
      const message = JSON.parse(row.value);
      postMessage(message);
      if (message.result) return;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    postMessage({paused:true});
  } finally { running = false; }
}

onmessage = async ({data}) => {
  try {
    if (data.pause) { paused = true; return; }
    if (data.request) await start(data.request);
    if (data.resume) paused = false;
    await advance();
  } catch (error) {
    postMessage({error:String(error.message || error).trim().split('\n').pop()});
  }
};
