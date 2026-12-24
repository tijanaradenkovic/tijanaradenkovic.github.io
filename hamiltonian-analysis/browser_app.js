'use strict';
(() => {
  const progress = $('progress'), stop = $('cancel'), pause = $('pause'), resume = $('resume');
  const labels = {
    loading:'Loading Python and SymPy (about 20 MB on first use)',
    initializing:'Preparing the symbolic engine', input:'Checking the action',
    analysis:'Computing constraints and Poisson brackets', report:'Building the report'
  };
  let timer, stage, started;
  function tick() {
    progress.textContent = stage + ' · ' + Math.floor((Date.now()-started)/1000) + ' s';
  }
  function end() {
    activeJob?.terminate();
    clearInterval(timer);
    pause.hidden = resume.hidden = true;
    finish();
  }
  function fail(message) {
    end();
    progress.textContent = 'Calculation stopped. No count inferred.';
    $('error').textContent = message;
  }
  $('form').onsubmit = event => {
    event.preventDefault();
    if (activeJob) return;
    clearCurrentResult();
    $('error').textContent = '';
    try {
      const input = requestInput();
      input.include_pdf = false;
      const worker = new Worker('browser_worker.js');
      activeJob = worker;
      lockModelInputs(true);
      $('run').disabled = true;
      pause.hidden = stop.hidden = false;
      pause.disabled = false;
      stage = labels.loading;
      started = Date.now();
      tick();
      timer = setInterval(tick,1000);
      worker.onerror = event => fail(event.message || 'Unable to load the calculation worker. Check your connection.');
      worker.onmessage = ({data}) => {
        if (worker !== activeJob) return;
        if (data.error) return fail(data.error);
        if (data.paused) {
          stage = 'Paused in this tab';
          pause.hidden = true;
          resume.hidden = false;
        } else if (data.result) {
          end();
          try {
            render(data.result);
            addHistory(data.result);
            progress.textContent = 'Finished in ' + ((Date.now()-started)/1000).toFixed(1) + ' s. See proof scope.';
            $('title').scrollIntoView({block:'start'});
          } catch (error) { fail(error.message); }
          return;
        } else if (!pause.disabled) stage = labels[data.phase] || phaseLabel(data.phase);
        tick();
      };
      worker.postMessage({request:input});
    } catch (error) { fail(error.message); }
  };
  pause.onclick = () => {
    pause.disabled = true;
    stage = 'Pause requested at the next phase boundary';
    tick();
    activeJob.postMessage({pause:true});
  };
  resume.onclick = () => {
    resume.hidden = true;
    pause.hidden = pause.disabled = false;
    stage = 'Continuing calculation';
    activeJob.postMessage({resume:true});
  };
  stop.onclick = () => {
    end();
    progress.textContent = 'Cancelled. Your input is still editable.';
  };
  $('open-verified-ym').onclick = () => window.open('yang_mills_bf_su2_verified.html','_blank','noopener');
  const controls = document.createElement('div');
  controls.className = 'run-controls';
  controls.append($('run'),pause,resume,stop,progress,$('error'));
  $('editor').after(controls);
  const extra = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Input files and examples';
  extra.append(summary,$('file').parentNode,$('save-input'),$('sample'),$('chain-sample'));
  controls.after(extra);
  const syncEditor = () => {
    $('sample').hidden = !Object.hasOwn(samples,$('mode').value);
    $('chain-sample').hidden = $('mode').value !== 'mechanical';
  };
  $('mode').addEventListener('change', syncEditor);
  const loadFile = $('file').onchange;
  $('file').onchange = async () => { await loadFile(); syncEditor(); };
  $('mode').value = 'affine';
  samples.affine = {name:'Abelian BF in 1+1 dimensions',fields:['At','Ax','B'],
    velocities:['vAt','vAx','vB'],spatial_coordinates:['x'],parameters:[],density:'B*(vAx - D(At,x))'};
  scopes.affine = 'Use a density at most linear in velocities. Choose Covariant TeX for Einstein summation or declare components directly.';
  updateMode();
  syncEditor();
})();
