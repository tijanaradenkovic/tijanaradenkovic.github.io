let covariantMode=false;
let declaredTensorFields=null;
'use strict';
const $=id=>document.getElementById(id);
let tensorMode=false,pdfPreviewUrl=null,reportUrls=[];
let current=null,activeJob=null,jsonMode=false,pollTimer=null,history=[];
const samples={graded_affine:{name:'Odd canonical pair',spatial_coordinates:['x'],fields:['theta','bar'],velocities:['vtheta','vbar'],parities:[1,1],parameters:[],density:'bar*vtheta'},affine:{name:'Canonical field pair',spatial_coordinates:['x'],fields:['q','p'],velocities:['vq','vp'],parameters:[],density:'p*vq - (p**2 + D(q,x)**2)/2'},mechanical:{name:'Singular mechanical system',coordinates:['q1','q2'],velocities:['v1','v2'],parameters:[],lagrangian:'(v1-q2)**2/2'}};
const gradedScope='Full declared Grassmann action. Computes graded Legendre data, exact primary multiplier reduction and parity-resolved diagnostics. Counts remain unconfirmed until closure and independence are proved.';
const rawGravityScope='Complete unreduced source action; the saved generic affine procedure computes constraints and leaves counts unresolved until it proves closure, regularity and independence.';
const scopes={einstein_yang_mills_2bf_u1:rawGravityScope,einstein_yang_mills_2bf_su2:rawGravityScope,constrained_scalar_gravity_3bf:rawGravityScope,constrained_2bf_gravity:rawGravityScope,majorana_3bf:gradedScope,weyl_3bf:gradedScope,dirac_gravity_3bf:gradedScope,graded_affine:gradedScope+' JSON: declare parities (0 even, 1 odd) in field order; use exact arithmetic and D(expression,x).',yang_mills_bf_symbolic:'Full constrained BF action with r = dim(g) and unassigned structure constants. Recomputes the indexed metric-Lie certificate; assumes Jacobi, a nondegenerate invariant metric and nonzero coupling. Local bulk count.',yang_mills_bf_u1:'Abelian constrained BF Yang–Mills action on a fixed coframe with g = 1. All 48 components are varied. A fresh calculation reports its own proof status.',yang_mills_bf_su2:'Full nonlinear constrained BF Yang–Mills action, JHEP 10 (2019) 222, Eq. (2.3). Computed from all dynamical and auxiliary fields through the general saved-action procedure. Counts require a completed proof on the displayed regular chart. Long calculations can be paused and resumed.',proca_bf_u1:'Abelov Proka model u ravnom prostor-vremenu: puno BF dejstvo sa masenim članom i svim pomoćnim poljima. Očekivane tri polarizacije prikazuju se tek kada sačuvani račun potvrdi zatvaranje, klasifikaciju i nezavisnost veza; nedovršen račun ostaje označen kao nepotvrđen.',scalar_electrodynamics_3bf:'Full nonlinear topological 3BF action for scalar electrodynamics (Symmetry 12, 620). Local bulk count; boundary and global modes are outside its scope. Long calculations can be paused and resumed.',three_bf_validated:'Validated 3BF geometry in the regular local bulk sector; primary and reduced secondary brackets computed.',gravity_2bf:'Full nonlinear brackets; degrees of freedom and class counts are linearized at the specified flat background.',three_bf_abstract:'Generic topological 3BF with free internal indices. Module axioms assumed; final stabilization remains unconfirmed.',maxwell:'Reference Maxwell theory in 3+1 dimensions.',yang_mills:'Reference SU(2) Yang–Mills theory in 3+1 dimensions.',bf_u1:'4D abelian BF theory, including second-class reduction and Bianchi reducibility.',bf_su2:'4D SU(2) BF theory, including second-class reduction and covariant Bianchi reducibility.',affine:'Saved raw-action Dirac calculation. Long calculations can be paused and resumed. Counts remain conditional on the displayed regularity conditions.',mechanical:'Finite-dimensional quadratic-velocity backend in a generic constant-rank sector.'};
const rawPresets=new Set(['einstein_yang_mills_2bf_u1','einstein_yang_mills_2bf_su2','constrained_scalar_gravity_3bf','constrained_2bf_gravity','scalar_electrodynamics_3bf','yang_mills_bf_u1','yang_mills_bf_su2','proca_bf_u1','majorana_3bf','weyl_3bf','dirac_gravity_3bf']);
const names=id=>$(id).value.split(',').map(x=>x.trim()).filter(Boolean);
function getSpec(){
  if(covariantMode)return compileCovariant($('covariant-density').value,JSON.parse($('covariant-config').value),$('mode').value==='graded_affine');
  return normalizeFormula(rawSpec())}
function rawSpec(){if(jsonMode)return JSON.parse($('spec').value);const spec={name:$('name').value,velocities:names('velocities'),parameters:names('parameters')};if($('mode').value==='mechanical'){spec.coordinates=names('fields');spec.lagrangian=$('density').value}else{spec.fields=names('fields');spec.spatial_coordinates=names('spatial');spec.density=$('density').value;if(declaredTensorFields!==null)spec.tensor_fields=declaredTensorFields;for(const [key,id] of [['background_fields','background-fields'],['constant_tensors','constant-tensors']]){const values=JSON.parse($(id).value||'[]');if(!Array.isArray(values))throw new Error(key+' must be a JSON list');if(values.length)spec[key]=values}}return spec}
function fillSpec(spec){if(typeof resetCovariant==='function')resetCovariant();declaredTensorFields=spec.tensor_fields?JSON.parse(JSON.stringify(spec.tensor_fields)):null;$('background-fields').value=JSON.stringify(spec.background_fields||[],null,2);$('constant-tensors').value=JSON.stringify(spec.constant_tensors||[],null,2);$('name').value=spec.name||'Action';$('fields').value=(spec.fields||spec.coordinates||[]).join(', ');$('velocities').value=(spec.velocities||[]).join(', ');$('spatial').value=(spec.spatial_coordinates||['x']).join(', ');$('parameters').value=(spec.parameters||[]).join(', ');$('density').value=spec.density??spec.lagrangian??'';$('spec').value=JSON.stringify(spec,null,2)}
const correctedFermionActions = {
  majorana_3bf: 'Majorana mass term −m vol M, where M is the sum of the two chiral mass bilinears. The stored transposed Pauli basis has torsion coefficient +2πℓₚ².',
  weyl_3bf: 'Massless Weyl action. The stored transposed Pauli basis has torsion coefficient +2πℓₚ².',
  dirac_gravity_3bf: 'Dirac action with ε₀₁₂₃ = +1, ε⁰¹²³ = −1 and Γ₅ = −Γ₀Γ₁Γ₂Γ₃. The spin connection uses −[Γₐ,Γᵦ]/4 for independent pairs.'
};
let fermionReportRequest;
function fermionAssetBase(mode) {
  return (document.body.dataset.browserSolver ? '' : '/gallery/') + mode;
}
async function matchFermionDeclaration(file, data) {
  const key = (file.name || "").replace(/\.action\.json$/, '');
  if (!Object.hasOwn(correctedFermionActions, key) || !Array.isArray(data.density)) return null;
  const response = await fetch(fermionAssetBase(key) + '.action.json');
  if (!response.ok) throw new Error('Unable to verify the component action.');
  const original = await response.json();
  const ordered = (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v;
  if (JSON.stringify(data, ordered) !== JSON.stringify(original, ordered))
    throw new Error('This large component action was edited. Run the modified declaration in the local form solver.');
  return key;
}
async function showFermionResult(mode) {
  const panel = $('fermion-result');
  if (!panel || !document.body) return;
  fermionReportRequest?.abort();
  panel.hidden = !Object.hasOwn(correctedFermionActions, mode);
  if (panel.hidden) return;
  const base = fermionAssetBase(mode);
  const request = new AbortController();
  fermionReportRequest = request;
  $('fermion-action').textContent = correctedFermionActions[mode];
  $('fermion-input').href = base + '.action.json';
  $('fermion-article').href = base + '.html';
  $('fermion-pdf').href = base + '.pdf';
  $('fermion-data').href = base + '.json';
  $('fermion-counts').textContent = 'Loading the completed Hamiltonian analysis…';
  try {
    const response = await fetch(base + '.json', {signal: request.signal});
    if (!response.ok) throw new Error('Report unavailable');
    const report = await response.json();
    if (request.signal.aborted) return;
    const odd = report.flow.odd;
    if (report.status !== 'conditional' || odd.beta_graph.length !== 0)
      throw new Error('Unexpected report revision');
    const table = document.createElement('table');
    table.setAttribute('aria-label', 'Regular-chart Hamiltonian classification');
    const header = table.createTHead().insertRow();
    for (const title of ['Parity','Pairs','First class','Second class','Local DoF']) {
      const cell = document.createElement('th');
      cell.scope = 'col'; cell.textContent = title; header.append(cell);
    }
    const body = table.createTBody();
    for (const parity of ['even','odd']) {
      const counts = report.counts[parity];
      const pairs = report.identities.conditional_frame.linearization[parity].primary;
      const row = body.insertRow();
      for (const value of [parity,pairs,counts.first_class,counts.second_class,counts.local_dof])
        row.insertCell().textContent = value;
    }
    const detail = document.createElement('p');
    const stages = report.identities.conditional_frame.linearization.odd;
    detail.textContent = 'Odd constraints by generation: ' + [stages.primary, ...stages.later_generations].join(' → ')
      + '. The auxiliary equations give βᵃ = 0. Odd DoF is half the reduced odd phase dimension before reality conditions.';
    $('fermion-counts').replaceChildren(table, detail);
  } catch (error) {
    if (!request.signal.aborted)
      $('fermion-counts').textContent = 'The verified result could not be loaded. Open the calculation record to inspect the derivation.';
  }
}
function updateMode(sample=true){if(typeof resetCovariant==='function')resetCovariant();clearCurrentResult();const mode=$('mode').value;showFermionResult(mode);$('scope').textContent=scopes[mode];$('open-verified-ym').hidden=mode!=='yang_mills_bf_su2';$('editor').hidden=!samples[mode];$('three-bf-editor').hidden=mode!=='three_bf_validated';$('gravity-editor').hidden=mode!=='gravity_2bf';$('spatial-editor').hidden=mode==='mechanical';$('prescribed-editor').hidden=mode!=='affine';$('fields-label').textContent=mode==='mechanical'?'Coordinates':'Dynamical fields';$('expression-label').textContent=mode==='mechanical'?'Lagrangian · expression or TeX':'Lagrangian density · expression or TeX';if(sample&&samples[mode])fillSpec(samples[mode]);if(mode==='graded_affine'){jsonMode=true;$('structured').hidden=true;$('json-editor').hidden=false;$('json-mode').classList.add('selected');$('form-mode').classList.remove('selected')}$('form-mode').disabled=mode==='graded_affine';$('chain-sample').hidden=mode==='graded_affine'}
$('mode').onchange=()=>updateMode();$('sample').onclick=()=>{clearCurrentResult();fillSpec(samples[$('mode').value])};$('chain-sample').onclick=()=>{$('mode').value='mechanical';updateMode(false);fillSpec({name:'Four-generation constraint chain',coordinates:['q1','q2'],velocities:['v1','v2'],parameters:[],lagrangian:'v1**2/2+q1*q2'})};
$('json-mode').onclick=()=>{try{$('spec').value=JSON.stringify(getSpec(),null,2);jsonMode=true;$('structured').hidden=true;$('json-editor').hidden=false;$('json-mode').classList.add('selected');$('form-mode').classList.remove('selected')}catch(e){$('error').textContent=e.message}};
$('form-mode').onclick=()=>{if($('mode').value==='graded_affine')return;try{fillSpec(getSpec());jsonMode=false;$('structured').hidden=false;$('json-editor').hidden=true;$('form-mode').classList.add('selected');$('json-mode').classList.remove('selected')}catch(e){$('error').textContent=e.message}};
function requestInput(){const input={mode:$('mode').value,include_pdf:true};if(samples[input.mode])input.specification=getSpec();if(input.mode==='three_bf_validated')input.preset=$('three-bf-preset').value;if(input.mode==='gravity_2bf')input.covector=names('gravity-covector');return input}
function download(content,name,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('save-input').onclick=()=>{try{download(JSON.stringify(requestInput(),null,2),'hamiltonian-input.json','application/json')}catch(e){$('error').textContent=e.message}};
$('file').onchange=async()=>{try{const file=$('file').files[0];if(!file)return;if(file.size>1048576)throw new Error('Input file exceeds 1 MB');const data=JSON.parse(await file.text());const mode=data.mode||await matchFermionDeclaration(file,data)||(data.parities?'graded_affine':data.coordinates?'mechanical':'affine');if(!Object.hasOwn(scopes,mode))throw new Error('Unsupported mode in input file');$('mode').value=mode;updateMode(false);if(samples[mode]){fillSpec(data.specification||data);jsonMode=true;$('json-mode').onclick()}if(mode==='three_bf_validated')$('three-bf-preset').value=data.preset||'Abelian';if(mode==='gravity_2bf')$('gravity-covector').value=(data.covector||['1','2','3']).join(', ');$('error').textContent=''}catch(e){$('error').textContent=e.message}};
// Construct only known presentation MathML elements; imported nodes never enter the page directly.
const mathTags=new Set(['mrow','mi','mn','mo','mtext','msub','msup','msubsup','mfrac','msqrt','mroot','mfenced','mtable','mtr','mtd','mover','munder','munderover']);
const greekNames={alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',omicron:'ο',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',upsilon:'υ',phi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',partial:'∂'};
function mathIdentifier(name){
 const ns='http://www.w3.org/1998/Math/MathML',parts=name.split('_');let base=parts.shift(),indices=parts;
 const compact=base.match(/^([A-Za-zα-ωΑ-Ω]+)([0-9]+)$/);if(compact){base=compact[1];indices=[compact[2],...indices]}
 const node=document.createElementNS(ns,/^[0-9]+$/.test(base)?'mn':'mi');node.textContent=greekNames[base]||base;
 if(!indices.length)return node;
 const sub=document.createElementNS(ns,'msub');sub.append(node);
 if(indices.length===1)sub.append(mathIdentifier(indices[0]));else{const row=document.createElementNS(ns,'mrow');indices.forEach((index,i)=>{if(i){const comma=document.createElementNS(ns,'mo');comma.textContent=',';row.append(comma)}row.append(mathIdentifier(index))});sub.append(row)}return sub;
}
function appendDimensionText(container,text){
 const value=String(text),pattern=/\br_[ghl]\b/g;let last=0;
 for(const match of value.matchAll(pattern)){container.append(document.createTextNode(value.slice(last,match.index)));const math=document.createElementNS('http://www.w3.org/1998/Math/MathML','math');math.append(mathIdentifier(match[0]));container.append(math);last=match.index+match[0].length}container.append(document.createTextNode(value.slice(last)));
}
function mathNode(node){if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent);if(node.nodeType!==Node.ELEMENT_NODE||!mathTags.has(node.localName))throw new Error('Unsupported MathML');if(node.localName==='mi'&&/^[A-Za-zα-ωΑ-Ω][A-Za-z0-9α-ωΑ-Ω_]*$/.test(node.textContent))return mathIdentifier(node.textContent);if(node.localName==='mfenced'){const row=document.createElementNS('http://www.w3.org/1998/Math/MathML','mrow');const add=text=>{const mo=document.createElementNS('http://www.w3.org/1998/Math/MathML','mo');mo.textContent=text;row.append(mo)};add(node.getAttribute('open')??'(');const children=Array.from(node.children);children.forEach((child,i)=>{if(i)add(',');row.append(mathNode(child))});add(node.getAttribute('close')??')');return row}const out=document.createElementNS('http://www.w3.org/1998/Math/MathML',node.localName);for(const child of node.childNodes)out.append(mathNode(child));return out}
function renderEquation(container,eq){container.replaceChildren();try{const xml=new DOMParser().parseFromString(eq.mathml.replaceAll('<mo><</mo>','<mo>&lt;</mo>'),'application/xml');if(xml.querySelector('parsererror'))throw new Error('Invalid MathML');const math=document.createElementNS('http://www.w3.org/1998/Math/MathML','math');math.setAttribute('display','block');math.append(mathNode(xml.documentElement));container.append(math)}catch{const code=document.createElement('code');code.textContent=eq.text;container.append(code)}container.title=eq.text}
function listEquations(id,items,empty){$(id).replaceChildren();if(!items.length){$(id).textContent=empty;$(id).classList.add('muted');return}$(id).classList.remove('muted');for(const eq of items){const div=document.createElement('div');div.className='equation';renderEquation(div,eq);$(id).append(div)}}
function showTab(name){if(name==='derivation'){name='overview';$('steps').scrollIntoView({block:'start'})}document.querySelectorAll('.tab').forEach(el=>el.hidden=el.id!==`tab-${name}`);document.querySelectorAll('[data-tab]').forEach(el=>el.classList.toggle('selected',el.dataset.tab===name));if(name==='lineage')requestAnimationFrame(drawLineageEdges)}
document.querySelectorAll('[data-tab]').forEach(el=>el.onclick=()=>showTab(el.dataset.tab));
function renderConstraints(){if(!current)return;const displayed=displayedResult(current);const stage=$('generation').value,search=$('search').value.toLowerCase();const visible=displayed.constraints.map((c,i)=>({...c,index:i+1})).filter(c=>(stage==='all'||String(c.generation)===stage)&&`${c.text} ${c.origin}`.toLowerCase().includes(search));$('constraints').replaceChildren();$('constraint-count').textContent=`${visible.length} of ${displayed.constraints.length} ${tensorMode?'tensor families':'component expressions'}`;for(const c of visible){const div=document.createElement('div');div.className='constraint';const small=document.createElement('small');small.textContent=`${c.id||'φ'+c.index} · Generation ${c.generation} · ${c.origin}`;const eq=document.createElement('div');eq.className='equation';renderEquation(eq,c);const relation=document.createElement('span');relation.textContent=' ≈ 0';if(!c.relation_included)eq.append(relation);div.append(small,eq);appendFamilyComponents(div,c);$('constraints').append(div)}}
$('generation').onchange=renderConstraints;$('search').oninput=renderConstraints;
function render(result){renderApplicationVersion(result);current=result;$('source-note').hidden=!result.restored;$('source-note').textContent=result.restored?'Opened saved calculation. Its contents have not been recalculated or independently verified during this session.':'';tensorMode=Boolean(result.tensor_view);$('view-toggle').hidden=!result.tensor_view;$('title').textContent=result.title;$('status').hidden=false;$('status').textContent={partial:'Partial analysis',benchmark:'Reference benchmark',generic_sector:'Generic sector'}[result.status]||result.status;$('notice').textContent=result.pending.join(' ');renderSummaryCards(result);$('generations').replaceChildren();$('generation').replaceChildren(new Option('All generations','all'));for(const [generation,count]of Object.entries(result.generations)){const tr=document.createElement('tr');for(const val of [generation,count]){const td=document.createElement('td');appendDimensionText(td,val);tr.append(td)}$('generations').append(tr);$('generation').add(new Option(`Generation ${generation}`,generation))}$('search').value='';renderConstraints();$('dof').textContent=result.dof_formula||'Unconfirmed: a complete classification and independence analysis is still required.';listEquations('regularity',result.regularity,'No explicit factors returned by this adapter. This is not an exceptional-sector analysis.');listEquations('reducibility',result.reducibility,'No reducibility identities returned by this mode.');listEquations('compatibility',result.compatibility,'No nonzero compatibility expressions returned.');renderBracketBlocks(result);$('equations').textContent=result.constraints.map(c=>c.latex+' \\approx 0').join('\n\n');$('empty').hidden=true;$('results').hidden=false;prepareDownloads(result);renderPresentation();showTab('overview')}
function addHistory(result){history.unshift(result);history=history.slice(0,5);$('history').replaceChildren();$('history-panel').hidden=false;for(const item of history){const button=document.createElement('button');button.className='secondary history-item';button.textContent=item.title;const small=document.createElement('small');small.textContent=`${item.constraints.length} expressions · ${item.status}`;button.append(small);button.onclick=()=>render(item);$('history').append(button)}}
async function api(path,options){const response=await fetch(path,options);const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed');return data}
function lockModelInputs(locked){for(const id of ['mode','open-verified-ym','three-bf-preset','gravity-covector','file','name','fields','velocities','spatial','parameters','background-fields','constant-tensors','density','spec','tex-file','tex-convert','covariant-mode','covariant-density','covariant-config','bf-four','covariant-back','covariant-preview','sample','chain-sample','json-mode','form-mode'])$(id).disabled=locked;$('form-mode').disabled=locked||$('mode').value==='graded_affine';}
let resumeJobId=null;
const savedJobKey='hamiltonian.savedActionJob';
const phaseNames={graded_legendre:'Deriving graded Legendre data',graded_primary:'Reducing graded primary multiplier equations',graded_linear_stabilization:'Stabilizing independent graded constraints',graded_regular_stabilization:'Stabilizing nonlinear graded constraints on a regular chart',graded_differential_stabilization:'Stabilizing graded differential operator constraints',graded_variable_stabilization:'Stabilizing nonlinear differential graded constraints',graded_variable_classification:'Proving tangent, gauge and regular differential rank',graded_equivalent_family_classification:'Proving differential constraint family equivalence',graded_projective_classification:'Proving projective differential closure',graded_projective_free_frame:'Constructing an independent reduced differential frame',graded_projective_full_frame:'Proving independent first- and second-class differential frames',graded_jet_graph_discovery:'Discovering exact unit spatial-jet graph',graded_jet_graph_reduction:'Replaying spatial differential constraint consequences',graded_residual_membership_start:'Binding residual equation ledger',graded_residual_membership:'Proving exact residual differential relations',graded_affine_incidence_start:'Discovering affine graph components',graded_affine_incidence:'Certifying conditional affine blocks',graded_affine_solve_start:'Binding explicit graph search',graded_affine_solve:'Solving affine blocks exactly',graded_affine_transport_start:'Preparing graph transport',graded_affine_transport:'Replaying all differential obligations',graded_joint_tangency_start:'Deriving active graph consistency equations',graded_joint_tangency:'Reducing joint affine compatibility',graded_joint_tangency_finish:'Replaying exact joint graph proof',graded_joint_graph_continuation:'Transporting joint graph and differential compatibility',graded_joint_residual_chart:'Testing implicit residual constraint independence',graded_joint_weighted_symbol:'Testing guarded weighted differential independence',graded_factored_transport_start:'Binding remaining odd affine blocks',graded_affine_tail:'Projecting affine target coefficients exactly',graded_affine_tail_finish:'Verifying selected graph tangencies',graded_factored_transport:'Transporting exact factored odd affine graph',graded_factored_residual_start:'Binding cleared residual numerator ledger',graded_factored_residual:'Replaying exact cleared residual membership',graded_exterior_membership_start:'Binding remaining exterior constraints',graded_exterior_membership:'Proving full Grassmann membership',graded_disconnected_stabilization:'Stabilizing independent source components',graded_disconnected_classification:'Verifying joint regular chart',graded_graph_replay:'Deriving exact graded secondary operators',graded_graph_compatibility:'Projecting graded compatibility equations',graded_unresolved:'Stopped at an unresolved graded stage',legendre:'Deriving canonical momenta',primary_stability:'Checking primary consistency',configuration_reduction:'Reducing configuration conditions',configuration_evolution:'Building configuration evolution equations',candidate_configuration_reduction:'Reducing new consistency conditions',candidate_configuration_evolution:'Building continued configuration evolution',deferred_membership:'Proving constraint relations',primary_audit:'Checking original primary constraints',canonical_closure:'Checking Dirac closure',regular_classification:'Classifying constraints',bind_original_action:'Verifying the original action',complete:'Calculation complete'};
function phaseLabel(phase){return phaseNames[phase]||(phase?phase.replaceAll('_',' '):'Preparing the action')}
function rememberJob(id){try{if(id)localStorage.setItem(savedJobKey,id);else localStorage.removeItem(savedJobKey)}catch(e){/* Server-side saving still works when browser storage is unavailable. */}}
function finish(){lockModelInputs(false);activeJob=null;clearTimeout(pollTimer);$('run').disabled=false;$('cancel').hidden=true}
function restoreJobInput(job){if(['affine','graded_affine'].includes(job.input?.mode)){$('mode').value=rawPresets.has(job.input.model_preset)?job.input.model_preset:job.input.mode;updateMode(false);if(job.input.specification)fillSpec(job.input.specification)}}
function acceptJob(job){
 $('progress').textContent=`${job.status.replaceAll('_',' ')} · ${phaseLabel(job.phase)} · ${job.elapsed_seconds}s`;
 if(job.status==='running'||job.status==='pausing'){
  if(job.resumable)rememberJob(job.id);
  $('cancel').textContent=job.resumable?'Pause and save calculation':'Cancel calculation';
  $('cancel').disabled=job.status==='pausing';$('cancel').hidden=false;
  pollTimer=setTimeout(()=>pollJob(job.id),1000);return;
 }
 if(job.result){render(job.result);if(job.status==='completed'||job.status==='unresolved')addHistory(job.result)}
 finish();$('cancel').disabled=false;
 if(job.resumable&&job.status!=='completed'){
  resumeJobId=job.id;rememberJob(job.id);$('resume').hidden=false;
  $('progress').textContent+= ' · Saved; resume from the last completed step.';
  $('error').textContent=job.error||job.reason||'';
 }else{if(job.resumable||job.status==='unresolved'){resumeJobId=null;rememberJob(null)}$('resume').hidden=!resumeJobId;if(job.status==='unresolved'){$('progress').textContent+=' · Checkpoint saved; further solver work required.';$('error').textContent=job.reason||'Count not certified.'}else if(job.status!=='completed')$('error').textContent=job.error||'No completed result'}
}
async function pollJob(id){try{const job=await api(`/api/jobs/${id}`);if(activeJob!==id)return;acceptJob(job)}catch(e){if(activeJob!==id)return;$('error').textContent=e.message;$('progress').textContent='Status unavailable; the calculation may still be running.';$('cancel').hidden=false;pollTimer=setTimeout(()=>pollJob(id),2000)}}
$('form').onsubmit=async event=>{clearCurrentResult();event.preventDefault();$('error').textContent='';try{const input=requestInput();lockModelInputs(true);$('run').disabled=true;$('resume').hidden=true;$('progress').textContent='Starting calculation…';const job=await api('/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});activeJob=job.id;if(job.resumable){resumeJobId=null;rememberJob(job.id)}acceptJob(job)}catch(e){$('error').textContent=e.message;finish()}};
$('cancel').onclick=async()=>{if(!activeJob)return;try{const id=activeJob;const job=await api(`/api/jobs/${id}`,{method:'DELETE'});clearTimeout(pollTimer);acceptJob(job)}catch(e){$('error').textContent=e.message}};
$('resume').onclick=async()=>{if(!resumeJobId)return;try{$('error').textContent='';const id=resumeJobId;const saved=await api(`/api/jobs/${id}`);restoreJobInput(saved);lockModelInputs(true);$('run').disabled=true;$('resume').hidden=true;const job=await api(`/api/jobs/${id}/resume`,{method:'POST'});activeJob=job.id;acceptJob(job)}catch(e){$('error').textContent=e.message;finish();$('resume').hidden=false}};
async function restoreSavedActionJob(){let id;try{id=localStorage.getItem(savedJobKey)}catch(e){return}if(!/^[a-f0-9]{32}$/.test(id||''))return;try{const job=await api(`/api/jobs/${id}`);restoreJobInput(job);activeJob=id;lockModelInputs(true);$('run').disabled=true;acceptJob(job)}catch(e){$('progress').textContent='The saved calculation is temporarily unavailable. Reopen this page when the same local server is running.'}}
if(!document.body?.dataset?.browserSolver)window.addEventListener('DOMContentLoaded',restoreSavedActionJob);
$('download-json').onclick=()=>{if(current)download(JSON.stringify(current,null,2),texFilename(current).slice(0,-4)+'.json','application/json')};updateMode();

function texFilename(result){
 const supplied=result.export?.tex_filename;
 if(typeof supplied==='string'&&/^[a-z0-9-]{1,125}\.tex$/.test(supplied))return supplied;
 const slug=(result.title||result.mode||'model').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'model';
 const scope=result.mode==='gravity_2bf'?'-linearized':result.mode==='three_bf_abstract'?'-conditional':'';
 return 'hamiltonian-'+slug+scope+'.tex';
}
function releaseReportDownloads(){
 reportUrls.forEach(url=>URL.revokeObjectURL(url));reportUrls=[];pdfPreviewUrl=null;
 for(const id of ['download','final-tex','download-pdf','final-pdf']){const link=$(id);link.removeAttribute('href');link.setAttribute('aria-disabled','true')}
 $('report-preview').removeAttribute('src');$('report-preview').hidden=true;
 for(const id of ['report-model','final-report-model'])$(id).textContent='';
}
function prepareDownloads(result){
 releaseReportDownloads();
 const filename=texFilename(result),stem=filename.slice(0,-4);
 const tex=URL.createObjectURL(new Blob([result.tex],{type:'application/x-tex;charset=utf-8'}));reportUrls.push(tex);
 for(const id of ['download','final-tex']){const link=$(id);link.href=tex;link.download=filename;link.setAttribute('aria-disabled','false')}
 const model='Report for: '+result.title+' · '+(result.export?.scope||result.count_scope||result.pending.join(' '));
 for(const id of ['report-model','final-report-model'])$(id).textContent=model;
 let pdfUrl=null;
 if(result.pdf?.status==='ready'){
  const bytes=Uint8Array.from(atob(result.pdf.data_base64),char=>char.charCodeAt(0));pdfUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));reportUrls.push(pdfUrl);pdfPreviewUrl=pdfUrl;
  $('report-preview').src=pdfPreviewUrl+'#page=1';$('report-preview').hidden=false;
 }
 for(const id of ['download-pdf','final-pdf']){const link=$(id);link.download=stem+'.pdf';link.setAttribute('aria-disabled',String(!pdfUrl));if(pdfUrl)link.href=pdfUrl}
 const message=pdfUrl?(result.pdf.message||'PDF compiled from this exact TeX report.'):result.pdf?.message||'PDF was not requested for this calculation.';
 $('pdf-status').textContent=message;$('final-pdf-status').textContent=message;$('final-downloads').hidden=false;
}
function appendEquationPages(container,equations,weak=false){
 if(!equations.length)return;
 const holder=document.createElement('div');let page=0;const pages=Math.ceil(equations.length/30);
 let previous,next,selector;
 if(pages>1){
  const controls=document.createElement('div');controls.className='actions';
  previous=document.createElement('button');next=document.createElement('button');selector=document.createElement('select');
  previous.textContent='Previous equations';next.textContent='Next equations';selector.setAttribute('aria-label','Equation page');
  for(let i=0;i<pages;i++)selector.add(new Option(`Page ${i+1}/${pages}`,String(i+1)));
  controls.append(previous,selector,next);container.append(controls);
 }
 container.append(holder);
 const draw=()=>{
  holder.replaceChildren();
  for(const equation of equations.slice(page*30,(page+1)*30)){
   const div=document.createElement('div');div.className='equation';renderEquation(div,equation);
   if((weak||equation.is_constraint)&&!equation.relation_included){const zero=document.createElement('span');zero.textContent=' ≈ 0';div.append(zero)}appendFamilyComponents(div,equation);holder.append(div);
  }
  if(selector){selector.value=String(page+1);previous.disabled=page===0;next.disabled=page+1===pages}
 };
 if(selector){previous.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};selector.onchange=()=>{page=Number(selector.value)-1;draw()}}
 draw();
}
function renderSteps(result){
 $('steps').replaceChildren();
 for(const step of result.steps||[]){
  const section=document.createElement('section');section.className='derivation-step';section.dataset.step=step.id;
  const title=document.createElement('h3');title.textContent=step.title;
  const note=document.createElement('p');note.className='muted';note.textContent=step.note;
  const status=document.createElement('small');status.textContent=step.status.replaceAll('_',' ');section.append(title,status,note);
  if(step.report_page){const open=document.createElement('button');open.className='secondary report-section-link';open.textContent='Open this section in report';open.onclick=()=>showReportPage(step.report_page);section.append(open)}
  appendEquationPages(section,step.equations);
  for(const group of step.groups||[]){const heading=document.createElement('h3');heading.textContent=({2:'Secondary constraints',3:'Tertiary constraints'}[group.generation]||'Generation '+group.generation);section.append(heading);appendEquationPages(section,group.items,true)}
  if(step.id==='brackets'&&(result.brackets||(result.bracket_blocks||[]).length)){const target=document.createElement('div');const scope=document.createElement('p');section.append(scope,target);renderBracketBlocks(result,target,scope)}
  if(step.id==='classification')renderCountTable(section,result);
  if(step.id==='action')renderFieldDeclarations(section,result);
  if(step.id==='audit')renderDiracAudit(section,result);
  if(step.id==='consistency'){renderPhaseTransitions(section,result);renderGenerationEvidence(section,result);}
  if(step.id==='reducibility'&&result.geometry_certificate){const proof=result.geometry_certificate;const note=document.createElement('p');note.className='scope';note.textContent=proof.identity_count+' geometric identities: '+proof.identity_status+'. Completeness: '+proof.completeness_certified+'. Scope: '+proof.completeness_scope+(proof.obstruction?' · '+proof.obstruction:'');section.append(note)}
  if(tensorMode&&current?.tensor_view)appendComponentAudit(section,step.id);
  if(step.id==='consistency')for(const row of result.consistency_steps||[]){
   const detail=document.createElement('details');const summary=document.createElement('summary');summary.textContent=`${row.constraint}: ${row.outcome.replaceAll('_',' ')}`;detail.append(summary);
   for(const key of ['raw','reduced']){const label=document.createElement('p');label.className='muted';label.textContent=key==='raw'?'Raw Poisson bracket with H_T':(row.reduction_scope||'Reduced on constraints available at this step');detail.append(label);appendEquationPages(detail,[row[key]])}if(row.closure_witness){const label=document.createElement('p');label.textContent='Exactly replayed weak-closure identity';detail.append(label);appendEquationPages(detail,[row.closure_witness])}section.append(detail);
  }
  $('steps').append(section);
 }
}
function inspectNode(node,result){const panel=$('lineage-inspector');panel.replaceChildren();panel.hidden=false;const h=document.createElement('h3');h.textContent=`${node.id} · Generation ${node.generation}`;const eq=document.createElement('div');eq.className='equation';renderEquation(eq,node.equation);const p=document.createElement('p');p.className='muted';p.textContent=`Origin: ${node.origin}`;panel.append(h,eq,p);if(node.report_page){const button=document.createElement('button');button.className='secondary';button.textContent='Open tensor definition in report';button.onclick=()=>showReportPage(node.report_page);panel.append(button)}const trace=(result.consistency_steps||[]).find(row=>row.constraint===node.id);if(trace){const status=document.createElement('p');status.textContent=trace.outcome.replaceAll('_',' ');panel.append(status);for(const key of ['raw','reduced']){const label=document.createElement('p');label.textContent=key==='raw'?'Raw consistency bracket':(trace.reduction_scope||'Reduced consistency condition');const div=document.createElement('div');div.className='equation';renderEquation(div,trace[key]);panel.append(label,div)}}else{const note=document.createElement('p');note.className='muted';note.textContent='The backend retains this origin, but a complete terminal consistency audit is not stored in this mode.';panel.append(note)}const descendants=result.lineage.edges.filter(e=>e.source===node.id).map(e=>e.target);const links=document.createElement('p');links.textContent='Recorded descendants: '+(descendants.join(', ')||'none recorded');panel.append(links);panel.scrollIntoView({behavior:'auto',block:'nearest'})}
function renderLineage(result){const graph=result.lineage;$('lineage-forest').replaceChildren();$('lineage-inspector').hidden=true;if(!graph){$('lineage-scope').textContent='No lineage data available.';return}$('lineage-scope').textContent=graph.scope+(graph.unresolved.length?' Unresolved origins: '+graph.unresolved.join(', '):'');const targets=new Set(graph.edges.map(e=>e.target));const roots=graph.nodes.filter(n=>!targets.has(n.id)).sort((a,b)=>Number(graph.edges.some(e=>e.source===b.id))-Number(graph.edges.some(e=>e.source===a.id)));for(const root of roots){const card=document.createElement('div');card.className='lineage-tree';const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('lineage-edges');svg.setAttribute('aria-hidden','true');card.append(svg);let level=[root];const visited=new Set();while(level.length){const row=document.createElement('div');row.className='lineage-level';row.style.gridTemplateColumns=`repeat(${Math.min(5,level.length)},minmax(150px,1fr))`;const next=[];for(const node of level){if(visited.has(node.id))continue;visited.add(node.id);const button=document.createElement('button');button.className='lineage-node';button.dataset.constraint=node.id;button.dataset.generation=String(node.generation);const label=document.createElement('span');label.textContent=`${node.id} · ${node.generation===1?'Primary':node.generation===2?'Secondary':node.generation===3?'Tertiary':'Generation '+node.generation}`;const eq=document.createElement('div');eq.className='node-equation';renderEquation(eq,node.equation);button.append(label,eq);button.onclick=()=>inspectNode(node,result);row.append(button);for(const edge of graph.edges.filter(e=>e.source===node.id)){const child=graph.nodes.find(n=>n.id===edge.target);if(child)next.push(child)}}card.append(row);level=next}card.dataset.root=root.id;$('lineage-forest').append(card)}requestAnimationFrame(drawLineageEdges)}
function drawLineageEdges(){const graph=current&&displayedResult(current).lineage;if(!graph||$('tab-lineage').hidden)return;const ns='http://www.w3.org/2000/svg';for(const card of document.querySelectorAll('.lineage-tree')){const svg=card.querySelector('svg');svg.replaceChildren();const bounds=card.getBoundingClientRect();svg.setAttribute('viewBox',`0 0 ${bounds.width} ${bounds.height}`);svg.setAttribute('width',bounds.width);svg.setAttribute('height',bounds.height);const defs=document.createElementNS(ns,'defs'),marker=document.createElementNS(ns,'marker');const id='arrow-'+card.dataset.root;for(const [key,value]of Object.entries({id,viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'6',markerHeight:'6',orient:'auto-start-reverse'}))marker.setAttribute(key,value);const tip=document.createElementNS(ns,'path');tip.setAttribute('d','M 0 0 L 10 5 L 0 10 z');tip.setAttribute('fill',getComputedStyle(document.documentElement).getPropertyValue('--accent2').trim());marker.append(tip);defs.append(marker);svg.append(defs);for(const edge of graph.edges){const source=card.querySelector(`[data-constraint="${edge.source}"]`),target=card.querySelector(`[data-constraint="${edge.target}"]`);if(!source||!target)continue;const a=source.getBoundingClientRect(),b=target.getBoundingClientRect();const x1=a.left+a.width/2-bounds.left,y1=a.bottom-bounds.top,x2=b.left+b.width/2-bounds.left,y2=b.top-bounds.top;const path=document.createElementNS(ns,'path');path.setAttribute('d',`M ${x1} ${y1} C ${x1} ${(y1+y2)/2}, ${x2} ${(y1+y2)/2}, ${x2} ${y2-2}`);path.setAttribute('fill','none');path.setAttribute('stroke',getComputedStyle(document.documentElement).getPropertyValue('--accent2').trim());path.setAttribute('stroke-width','2');path.setAttribute('marker-end',`url(#${id})`);const title=document.createElementNS(ns,'title');title.textContent=edge.label;path.append(title);svg.append(path)}}}
window.addEventListener('resize',drawLineageEdges);

function displayedResult(result){
 if(!tensorMode||!result.tensor_view)return result;
 const view=result.tensor_view;
 const replacements={curvatures:view.curvatures,action:view.action,hamiltonian:view.hamiltonians,momenta:view.momenta,legendre:view.primaries,consistency:result.action_run?result.equivalent_constraints:view.secondaries,variation:view.variation,bianchi:view.bianchi,split:view.split,brackets:view.bracket_equations};
 const pages=view.report_pages===false?{}:{action:1,momenta:1,legendre:2,hamiltonian:2,consistency:3};
 const steps=(result.steps||[]).map(step=>({...step,
  note:step.id==='action'?(view.conventions||step.note):step.id==='variation'&&view.variation?(view.variation_note||step.note):step.note,
  equations:replacements[step.id]||step.equations,
  report_page:view.report_pages===false?undefined:(pages[step.id]||step.report_page)}));
 if(view.variation&&!steps.some(step=>step.id==='variation'))steps.splice(1,0,{id:'variation',title:'First variation',note:view.variation_note||'Exact tensor Euler families with the boundary current Θ; no equations of motion imposed.',status:'formal_module',equations:view.variation,report_page:view.report_pages===false?undefined:1});
 if(view.bianchi?.length&&!steps.some(step=>step.id==='bianchi'))steps.push({id:'bianchi',title:'Bianchi identities',note:'Geometric curvature identity; this is not an extra canonical constraint or a completeness proof.',status:view.bianchi_status||'formal_geometry',equations:view.bianchi});
 if(view.curvatures?.length&&!steps.some(step=>step.id==='curvatures'))steps.splice(1,0,{id:'curvatures',title:'Definitions and index conventions',note:view.conventions||'Declared tensor definitions; the component calculation and its proof scope are retained.',status:'tensor_notation',equations:view.curvatures,report_page:view.report_pages===false?undefined:1});
 return {...result,constraints:view.constraints,lineage:view.lineage,consistency_steps:result.consistency_steps||[],steps};
}
function showReportPage(page){showTab('report');if(pdfPreviewUrl){$('report-preview').src=pdfPreviewUrl+'#page='+page;$('report-preview').scrollIntoView({block:'nearest'})}else{$('pdf-status').scrollIntoView({block:'nearest'})}}
function renderPresentation(){if(!current)return;$('tensor-view').classList.toggle('selected',tensorMode);$('component-view').classList.toggle('selected',!tensorMode);$('tensor-view').setAttribute('aria-pressed',String(tensorMode));$('component-view').setAttribute('aria-pressed',String(!tensorMode));$('hamiltonian').hidden=tensorMode;if(!tensorMode)renderEquation($('hamiltonian'),current.hamiltonian);$('compact-hamiltonian').hidden=!tensorMode;if(tensorMode){$('tensor-hamiltonians').replaceChildren();for(const eq of current.tensor_view.hamiltonians||[]){const div=document.createElement('div');div.className='equation';renderEquation(div,eq);$('tensor-hamiltonians').append(div)}}renderBracketBlocks(current);const result=displayedResult(current);renderSymbolLegend(current);renderGenerationTable(result);renderConstraints();renderSteps({...result,steps:uniformDerivation(result)});renderLineage(result)}
$('tensor-view').onclick=()=>{tensorMode=true;renderPresentation()};
$('component-view').onclick=()=>{tensorMode=false;renderPresentation()};
$('open-hamiltonian').onclick=()=>showReportPage(current?.tensor_view?.report_pages===false?1:2);

$('result-file').onchange=async()=>{try{if(activeJob)throw new Error('Wait for the current calculation or cancel it before opening a saved result.');const file=$('result-file').files[0];if(!file)return;if(file.size>20000000)throw new Error('Saved calculation exceeds the 20 MB limit.');const result=validateSavedResult(JSON.parse(await file.text()));if(!Object.hasOwn(scopes,result.mode))throw new Error('Unsupported analysis mode in saved calculation.');const restored={...result,restored:true};render(restored);addHistory(restored);$('progress').textContent='Saved calculation opened; no analysis was rerun.';$('error').textContent=''}catch(e){$('error').textContent=e.message}finally{$('result-file').value=''}};

function renderGenerationTable(result){
 const groups=groupConstraintGenerations(result.constraints);
 $('generations').replaceChildren();
 for(const group of groups){
  const tr=document.createElement('tr');
  const count=tensorMode?group.items.length+' tensor families · '+group.items.reduce((total,item)=>total+(item.component_ids?.length||0),0)+' components':current.generations[String(group.generation)]??group.items.length;
  for(const text of [group.generation,count]){const td=document.createElement('td');td.textContent=String(text);tr.append(td)}
  $('generations').append(tr);
 }
}

function renderSymbolLegend(result){const legend=$('symbol-legend');legend.replaceChildren();const entries=[];for(const item of result.symbol_definitions||[])entries.push([item.symbol,item.meaning]);if(result.mode==='three_bf_abstract')entries.push(['r_g','Dimension of the Lie algebra g'],['r_h','Dimension of the Lie algebra h'],['r_l','Dimension of the Lie algebra l']);for(const space of result.tensor_metadata?.index_spaces||[]){if(space.dimension===0)continue;entries.push([space.symbols[0],space.name+' index · range '+space.first+'…'+space.last])}for(const item of result.input_declarations?.prescribed||[])entries.push([item.name,item.role==='background_fields'?'Prescribed spatial background; not varied':'Constant tensor; not varied']);const parameters=result.input?.specification?.parameters||[];for(const name of parameters)entries.push([name,'Constant parameter declared in the input']);legend.hidden=!entries.length;for(const [symbol,meaning]of entries){const item=document.createElement('p');const label=document.createElement('strong');const math=document.createElementNS('http://www.w3.org/1998/Math/MathML','math');math.append(mathIdentifier(symbol));label.append(math,document.createTextNode(' — '));item.append(label);appendDimensionText(item,meaning);legend.append(item)}}


function clearCurrentResult(){releaseReportDownloads();$('title').textContent='Analysis results';current=null;$('results').hidden=true;$('final-downloads').hidden=true;$('status').hidden=true;$('empty').hidden=false;}
$('three-bf-preset').onchange=clearCurrentResult;
$('gravity-covector').oninput=clearCurrentResult;
function renderCountTable(container,result){
 const table=document.createElement('table');
 const head=document.createElement('tr');for(const label of ['Quantity','Count']){const th=document.createElement('th');th.textContent=label;head.append(th)}table.append(head);
 for(const [key,value]of Object.entries(result.counts)){const tr=document.createElement('tr');for(const text of [key.replaceAll('_',' '),value??'Unconfirmed']){const td=document.createElement('td');appendDimensionText(td,text);tr.append(td)}table.append(tr)}container.append(table);
 const p=document.createElement('p');p.className='scope';p.textContent=result.count_scope||result.pending.join(' ');container.append(p);
 const eqfamily=result.graded_equivalent_family_proof;
 if(eqfamily){const title=document.createElement('h4');title.textContent='Independent equivalent differential constraint family';container.append(title);const note=document.createElement('p');note.textContent='The original constraint history remains unchanged for audit. The certified counts use the following '+eqfamily.retained_rows.length+' independent equivalent constraints; '+eqfamily.original_rows.length+' original rows are reconstructed in both directions.';container.append(note);appendEquationPages(container,eqfamily.retained_rows,true)}
 const factored=result.graded_factored_transport;
 if(factored){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Factored odd affine transport · '+factored.results.length+'/'+factored.source_ids.length+' rows';details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;for(const r of factored.results){const title=document.createElement('h4');title.textContent=JSON.stringify(r.source_id)+' · '+r.status.replaceAll('_',' ');holder.append(title);if(r.numerator.length){const note=document.createElement('p');note.textContent='Cleared denominator powers: '+r.denominator_powers.join(', ');holder.append(note);for(const v of r.numerator){const eq=document.createElement('p');eq.textContent=v.coefficient.text+' × '+v.odd_monomial.map(g=>g.text).join(' ');holder.append(eq)}}}}};container.append(details)}
 const joint=result.graded_joint_tangency;
 if(joint){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Active graph tangencies · '+joint.new_rows.length+' new equations · '+joint.records.length+'/'+joint.anchor_count+' joint blocks';details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;const note=document.createElement('p');note.textContent=joint.scope;holder.append(note);for(const r of joint.new_rows){const h=document.createElement('h4');h.textContent=JSON.stringify(r.source_id);holder.append(h);appendEquationPages(holder,[r.value],true)}for(const b of joint.records){const h=document.createElement('h4');h.textContent='Joint block '+b.index+(b.obstruction?' · '+b.obstruction:'');holder.append(h);if(b.rectangular)for(const r of b.rectangular.compatibility_rows){const id=document.createElement('p');id.textContent=JSON.stringify(r.source_id)+' · exact kernel compatibility';holder.append(id);appendEquationPages(holder,[r.value],true);for(const [i,m] of r.multipliers.entries()){const term=document.createElement('p');term.textContent=m.text+' × '+JSON.stringify(b.source_ids[i]);holder.append(term)}}}}};container.append(details)}
 const jointGraph=result.graded_joint_graph_continuation;
 if(jointGraph){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Joint graph transport · '+jointGraph.results.length+'/'+jointGraph.source_ids.length+' rows';details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;const note=document.createElement('p');note.textContent=jointGraph.scope;holder.append(note);for(const b of jointGraph.records){const h=document.createElement('h4');h.textContent='Block '+b.index+(b.obstruction?' · '+b.obstruction:'');holder.append(h);for(const r of b.rules){const p=document.createElement('p');p.textContent=r.target.text+' = '+r.value.text;holder.append(p)}}for(const r of jointGraph.results){const h=document.createElement('h4');h.textContent=JSON.stringify(r.source_id)+(r.unsupported?' · '+r.unsupported:'');holder.append(h);appendEquationPages(holder,[r.value],true)}if(jointGraph.membership){const p=document.createElement('p');p.textContent='Exact membership: '+jointGraph.membership.witnesses.filter(w=>w.status==='proved').length+' proved · '+jointGraph.membership.retained_ids.length+' retained';holder.append(p)}}};container.append(details)}
 const residualChart=result.graded_joint_residual_chart;
 if(residualChart){const d=document.createElement('details'),h=document.createElement('summary'),p=document.createElement('p');h.textContent=(residualChart.constraint_body_witness?'Implicit residual Jacobian':'Ambient Jacobian minor')+' · '+residualChart.source_ids.length+' rows';p.textContent=residualChart.scope;d.append(h,p);appendEquationPages(d,residualChart.guards,true);container.append(d)}
 const weighted=result.graded_joint_weighted_symbol;
 if(weighted){const d=document.createElement('details'),h=document.createElement('summary'),p=document.createElement('p');h.textContent='Weighted residual symbol · even '+weighted.ranks_plus[0]+', odd '+weighted.ranks_plus[1];p.textContent=weighted.scope;d.append(h,p);appendEquationPages(d,weighted.guards,true);container.append(d)}
 const tail=result.graded_affine_tail;
 if(tail){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Even affine coefficient projection · '+tail.records.length+'/'+tail.block_indices.length+' blocks';details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;const scope=document.createElement('p');scope.textContent=tail.scope;holder.append(scope);for(const b of tail.records){const heading=document.createElement('h4');heading.textContent='Block '+b.block_index+(b.obstruction?' · '+b.obstruction:'');holder.append(heading);for(const r of b.results){const note=document.createElement('p');note.textContent=JSON.stringify(r.source_id)+' · '+r.status;holder.append(note);appendEquationPages(holder,[r.replacement],true);for(const [i,m] of r.multipliers.entries()){const p=document.createElement('p');p.textContent='Subtract '+m.text+' × '+JSON.stringify(b.seed_ids[i]);holder.append(p)}}}}};container.append(details)}
 const tangent=result.graded_affine_tail_tangency;
 if(tangent){const p=document.createElement('p');p.className='scope';p.textContent='Selected tangent velocities: even '+tangent.velocity_counts_by_parity[0]+', odd '+tangent.velocity_counts_by_parity[1]+'. '+tangent.scope;container.append(p)}
 const residual=result.graded_factored_residual;
 if(residual){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Cleared residual equations · '+residual.discharged_ids.length+' proved redundant/zero · '+residual.retained_ids.length+' retained';details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;const scope=document.createElement('p');scope.textContent=residual.scope;holder.append(scope);for(const r of residual.expansions){const heading=document.createElement('h4');heading.textContent=JSON.stringify(r.source_id)+' · '+r.status.replaceAll('_',' ');holder.append(heading);if(r.polynomial)appendEquationPages(holder,[r.polynomial],true)}for(const r of residual.proofs){const heading=document.createElement('h4');heading.textContent=JSON.stringify(r.source_id)+' · '+r.status.replaceAll('_',' ');holder.append(heading);for(const q of r.terms){const term=document.createElement('p');term.textContent=q.coefficient.text+' × D'+JSON.stringify(q.axes)+' '+JSON.stringify(q.seed_id);holder.append(term)}}}};container.append(details)}
 const finiteInverseRounds=(result.graded_variable_rounds||[]).flatMap(r=>(r.projective?.prolonged_inverses||[]).map(b=>({round:r.round,...b})));
 if(finiteInverseRounds.length){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Finite differential inverse proofs · '+finiteInverseRounds.length;details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;for(const b of finiteInverseRounds){const h=document.createElement('h4');h.textContent='Round '+b.round+' · '+b.direction+' inverse · discovery order '+b.discovery_order;holder.append(h);const p=document.createElement('p');p.textContent=b.coefficient_method==='body_polynomial_exterior_lift'?'Polynomial body inverse (degree '+b.polynomial_degree+') with '+b.exterior_corrections+' exterior corrections; exact full normal-ordered product.':b.coefficient_method==='body_polynomial'?'Exact sparse body-polynomial coefficients, degree '+b.polynomial_degree+'. No new pivot division in this search.':'Exact graded coefficient split.';holder.append(p);appendEquationPages(holder,b.guards,true);const target=document.createElement('div'),note=document.createElement('p');holder.append(note,target);renderBracketBlocks({brackets:b.source,bracket_blocks:[b.inverse]},target,note,true)}}};container.append(details)}
 const projective=result.graded_projective_proof;
 if(projective){
  const title=document.createElement('h4');title.textContent=projective.full_classification?'Independent projective Dirac class proof':'Stable differential module ranks — not physical DoF';container.append(title);
  const scope=document.createElement('p');scope.textContent=projective.scope;container.append(scope);
  const table=document.createElement('table'),head=document.createElement('tr');
  for(const label of ['Parity','Stable reduced module rank','Half of stable rank']){const th=document.createElement('th');th.textContent=label;head.append(th)}table.append(head);
  for(const sector of projective.sectors){const tr=document.createElement('tr');for(const value of [sector.parity?'Odd':'Even',sector.reduced_module_stable_rank,sector.stable_half_dimension]){const td=document.createElement('td');td.textContent=String(value);tr.append(td)}table.append(tr)}
  container.append(table);
  if(projective.free_quotient){const note=document.createElement('p');note.textContent='Independent free reduced differential frame proved: even '+projective.free_quotient.rank_by_parity[0]+', odd '+projective.free_quotient.rank_by_parity[1]+(projective.full_classification?'. Independent free first- and second-class frames certified.':'. The ordinary Dirac classification remains unresolved.');container.append(note)}
  const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');
  if(projective.full_classification){const f=projective.full_classification;const note=document.createElement('p');note.textContent='Independent first-class constraints (even, odd): '+f.first_class_by_parity.join(', ')+'; second-class: '+f.second_class_by_parity.join(', ')+'.';container.append(note);for(const k of ['first','second']){const h=document.createElement('h4');h.textContent=k==='first'?'Independent first-class constraints':'Independent second-class constraints';container.append(h);appendEquationPages(container,f.transformed_constraints.filter(c=>c.class===k),true)}}
  summary.textContent='Inspect exact projective operator proof';details.append(summary,holder);let loaded=false;
  details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;for(const [key,frame] of Object.entries({...projective.frames,...(projective.free_quotient?.frames||{}),...(projective.full_classification?.frames||{})})){const heading=document.createElement('h4');heading.textContent=key.replaceAll('_',' ');holder.append(heading);const target=document.createElement('div'),note=document.createElement('p');holder.append(note,target);renderBracketBlocks({brackets:frame,bracket_blocks:[]},target,note,true)}}};container.append(details);
 }
}
function renderBracketBlocks(result,target=$('matrix'),scopeElement=$('matrix-scope'),expanded=false){
 const matrices=[result.brackets,...(result.bracket_blocks||[])].filter(Boolean);
 target.replaceChildren();scopeElement.textContent=matrices.length?'All supplied blocks are inspectable below.':'No matrix returned by this mode.';
 if(tensorMode&&!expanded&&result.tensor_view?.brackets?.length){
  for(const formula of result.tensor_view.brackets){const holder=document.createElement('div');holder.className='equation';renderEquation(holder,formula);const note=document.createElement('p');note.className='muted';note.textContent=formula.text;target.append(holder,note)}
  const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div'),scope=document.createElement('p');summary.textContent='Expand computed component coefficients';details.append(summary,scope,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;renderBracketBlocks(result,holder,scope,true)}};target.append(details);return;
 }

 for(const matrix of matrices){
  const section=document.createElement('section');const scope=document.createElement('p');scope.className='scope';scope.textContent=`${matrix.rows} × ${matrix.columns} · ${matrix.scope}`;section.append(scope);
  if(matrix.representation==='sparse_operator'){
   const pager=document.createElement('div');pager.className='actions';const prev=document.createElement('button'),next=document.createElement('button'),label=document.createElement('span');prev.textContent='Previous entries';next.textContent='Next entries';pager.append(prev,label,next);section.append(pager);
   const table=document.createElement('table');section.append(table);let page=0;
   const draw=()=>{table.replaceChildren();const head=document.createElement('tr');for(const text of ['Row (TeX index)','Column (TeX index)','Derivative powers','Coefficient']){const th=document.createElement('th');th.textContent=text;head.append(th)}table.append(head);
    const entries=matrix.entries.slice(page*30,(page+1)*30);for(const entry of entries){for(const term of entry.terms){const tr=document.createElement('tr');for(const text of [entry.row,entry.column,term.powers.map((power,i)=>`${matrix.coordinates[i]}:${power}`).join(', ')]){const td=document.createElement('td');td.textContent=String(text);tr.append(td)}const td=document.createElement('td');renderEquation(td,term.coefficient);tr.append(td);table.append(tr)}}
    const pages=Math.max(1,Math.ceil(matrix.entries.length/30));label.textContent=`Page ${page+1}/${pages} · ${matrix.entries.length} nonzero operator entries`;prev.disabled=page===0;next.disabled=page+1>=pages;
   };prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()};draw();
  }else{
   const table=document.createElement('table');matrix.entries.forEach((row,i)=>{const tr=document.createElement('tr');const th=document.createElement('th');th.textContent=`#${i+1}`;tr.append(th);for(const eq of row){const td=document.createElement('td');renderEquation(td,eq);tr.append(td)}table.append(tr)});section.append(table);
  }target.append(section);
 }
}

for(const id of ['name','fields','velocities','spatial','parameters','background-fields','constant-tensors','density','spec'])$(id).oninput=clearCurrentResult;

let serverRevision=null;
function renderApplicationVersion(result){
 const calculation=result?.provenance?.application_revision;
 const badge=$('application-version');
 if(result?.restored){badge.textContent=calculation?'Saved version · '+calculation.slice(0,12):'Saved calculation · version unknown';badge.title=serverRevision?'Current server revision: '+serverRevision:'Current server version unavailable';return}
 if(serverRevision&&calculation&&serverRevision!==calculation){badge.textContent='Version mismatch · restart the server';badge.title='The server and calculation loaded different code revisions.';return}
 const revision=calculation||serverRevision;
 if(revision){badge.textContent=(document.body?.dataset?.browserSolver?'Browser engine · ':'Local version · ')+revision.slice(0,12);badge.title='Calculator and interface source revision: '+revision}
}
if(!document.body?.dataset?.browserSolver&&typeof fetch==='function')fetch('/api/health',{cache:'no-store'}).then(response=>response.json()).then(health=>{serverRevision=health.application_revision;renderApplicationVersion(current)}).catch(()=>{$('application-version').textContent='Server version unavailable'});

function appendComponentAudit(container,stageId){
 const original=current.steps?.find(stage=>stage.id===stageId);
 const formulas=stageId==='consistency'?current.constraints.filter(c=>c.generation>1):(original?.equations||[]);
 if(!formulas.length)return;
 const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Computed component audit · '+formulas.length+' expressions';details.append(summary,holder);let loaded=false;
 details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;appendEquationPages(holder,formulas,stageId==='consistency')}};container.append(details);
}
function appendFamilyComponents(container,formula){
 if(!formula.component_ids?.length)return;
 const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Expand '+formula.component_ids.length+' computed components';details.append(summary,holder);let loaded=false;
 details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;const formulas=formula.component_ids.map(id=>current.constraints[Number(id.slice(1))-1]);appendEquationPages(holder,formulas,true)}};container.append(details);
 if(formula.selected_s_values){const selection=document.createElement('p');selection.className='muted';selection.textContent='s ∈ {'+formula.selected_s_values.join(', ')+'}; selected candidate rows p(s) = {'+formula.selected_row_indices.map(i=>i+1).join(', ')+'}';container.append(selection)}
}

function renderSummaryCards(result){
 const c=result.counts;
 let headline='Local DoF · '+(c.degrees_of_freedom??'unconfirmed');
 if(result.mode==='mechanical')headline='DoF · '+(c.degrees_of_freedom??'unconfirmed');
 if(result.status==='partial'){
  const last=result.action_run?.phase||Object.keys(result.generations||{}).at(-1);
  headline='DoF unconfirmed'+(last?' · Last recorded stage '+last:'');
  if(result.mode==='three_bf_abstract')headline+=' · Secondary preservation {C,H_T} ≈ 0 remains open';
 }
 if(result.mode==='gravity_2bf')headline='Linearized DoF · '+(c.degrees_of_freedom??'unconfirmed')+' · nonlinear count unconfirmed';
 if(result.mode==='graded_affine' && result.status!=='partial'){
  headline='Local DoF · '+['even','odd'].map(p=>p+' '+(c[p+'_dirac_dof']??'unconfirmed')+' (dim Γ = '+(c['reduced_phase_dimension_'+p]??'?')+')').join(' · ')+' · Half-dimension in each parity';
 }
 $('result-count').textContent=headline+' · '+(result.saved_verification?'saved checkpoint · ':'')+(result.certification?.level||result.status).replaceAll('_',' ');

 $('counts').replaceChildren();
 $('certificate-scope').textContent=(result.certification?.scope||result.count_scope||result.pending.join(' '))+' Closure: '+(result.certification?.closure||'not recorded')+'.';
 const level=result.certification?.level||(result.mode==='gravity_2bf'?'linearized':result.mode==='three_bf_abstract'?'conditional':'backend_scope');
 const metrics=gradedDisplayMetrics(result)||[{key:'total',label:'Recorded constraints',value:result.constraints.length,level:'recorded'},{key:'independent',label:'Independent constraints',value:null,level:'unresolved'},{key:'first_class',label:'First-class constraints',value:result.counts.first_class,level},{key:'second_class',label:'Second-class constraints',value:result.counts.second_class,level},{key:'degrees_of_freedom',label:'Physical degrees of freedom',value:result.counts.degrees_of_freedom,level}];
 for(const metric of metrics){const value=result.status==='partial'&&result.mode!=='gravity_2bf'&&metric.key==='degrees_of_freedom'?null:metric.value;const card=document.createElement('div');card.className='card'+(value===null?' unknown':'');card.dataset.metric=metric.key;const strong=document.createElement('strong');if(typeof value==='string'&&/r_[ghl]/.test(value))appendDimensionText(strong,value);else strong.textContent=value??'Not certified';const label=document.createElement('span'),status=document.createElement('small');label.textContent=metric.label;status.textContent=metric.level.replaceAll('_',' ');card.title=result.certification?.scope||result.count_scope||result.pending.join(' ');card.append(strong,label,status);$('counts').append(card)}
}
function renderGenerationEvidence(section,result){
 const groups=result.generation_evidence||[];if(!groups.length)return;
 const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Origin of every recorded generation';details.append(summary,holder);let loaded=false;
 details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;for(const group of groups){const title=document.createElement('h4');title.textContent='Generation '+group.generation+' · '+group.stored_rows+' stored rows';holder.append(title);for(const evidence of group.evidence){const row=document.createElement('p');row.textContent=evidence.constraint+': '+evidence.status.replaceAll('_',' ')+(evidence.rounds.length?' · rounds '+evidence.rounds.join(', '):'')+(evidence.sources.length?' · from '+evidence.sources.join(', '):'')+' · '+evidence.origin+(evidence.source_api?' · '+evidence.source_api+' · '+evidence.source_scope:'');holder.append(row)}}}};section.append(details);
}
function renderDiracAudit(section,result){
 if(result.action_run?.phase_history?.length){const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ol');summary.textContent='Saved computation history · '+result.action_run.phase_history.length+' completed steps';for(const step of result.action_run.phase_history){const item=document.createElement('li');item.textContent=phaseLabel(step.phase)+' · '+Number(step.seconds||0).toFixed(3)+'s';list.append(item)}details.append(summary,list);section.append(details)}
 const termination=result.termination;
 const budgets=result.computation_options||result.certification?.budgets;if(budgets&&Object.keys(budgets).length){const note=document.createElement('p');note.textContent='Recorded computation limits: '+JSON.stringify(budgets);section.append(note)}
 if(termination){const status=document.createElement('p');status.className='scope';status.textContent='Termination: '+termination.status+' · closed on stated chart: '+termination.closed_on_chart+(termination.obstruction?' · '+termination.obstruction:'');section.append(status);
  if(termination.classification_obstruction){const note=document.createElement('p');note.textContent=termination.classification_obstruction;section.append(note)}
  if(termination.backend_audit){const note=document.createElement('p');note.textContent='Backend closure audit: '+JSON.stringify(termination.backend_audit);section.append(note)}
  if(termination.pending_constraints?.length){const title=document.createElement('h4');title.textContent='Pending constraints beyond the computation budget';section.append(title);appendEquationPages(section,termination.pending_constraints,true)}
  for(const [i,branch]of (termination.multiplier_branches||[]).entries()){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Mechanical multiplier branch '+(i+1)+' · terminal replay '+(branch.preserved?'passed':'unresolved');details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;for(const key of ['assignments','residuals','regularity']){const title=document.createElement('h4');title.textContent=key;holder.append(title);appendEquationPages(holder,branch[key])}}};section.append(details)}
 }
 for(const round of result.dirac_trace||[]){
  const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Round '+round.round+' · '+round.constraint_rows.length+' rows tested · '+round.added_constraints.length+' new constraints · next generation '+round.next_generation;details.append(summary,holder);let loaded=false;
  details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;
   const scope=document.createElement('p');scope.textContent=round.scope+' '+(round.solution_scope||'');holder.append(scope);
   const coverage=document.createElement('p');coverage.textContent='Full constraint coverage: '+round.covers_full_system+' · proof: '+(round.proof_level||'recorded')+' · jet order: '+(round.differential_order??'not recorded');holder.append(coverage);
   for(const [title,equations]of [['Hamiltonian source densities',round.source_densities],['Computed multiplier equations',round.equations],['Particular multiplier solution',round.particular_multipliers],['Particular plus homogeneous solution',round.multiplier_solution_equations],['Arbitrary functions in the pivot solution',round.free_functions],['Weak remainders',round.weak_remainders],['New constraints',round.added_constraints],['Redundant conditions',round.redundant_conditions],['Pending conditions',round.pending_conditions],['Pending multiplier sources',round.pending_multiplier_sources],['Regular-chart factors',round.regularity]]){const heading=document.createElement('h4');heading.textContent=title;holder.append(heading);if(equations?.length)appendEquationPages(holder,equations);else{const empty=document.createElement('p');empty.className='muted';empty.textContent='None recorded.';holder.append(empty)}}
   for(const [title,matrix]of [['Multiplier Poisson operators',round.multiplier_operators],['Homogeneous multiplier basis',round.free_multiplier_basis],['Unresolved differential multiplier operators',round.pending_multiplier_operators]]){const heading=document.createElement('h4');heading.textContent=title;holder.append(heading);if(matrix){const target=document.createElement('div'),note=document.createElement('p');holder.append(note,target);renderBracketBlocks({brackets:matrix,bracket_blocks:[]},target,note,true)}else{const empty=document.createElement('p');empty.textContent='Not recorded.';holder.append(empty)}}
   const free=document.createElement('p');free.textContent='Free primary multiplier columns (one-based): '+round.free_multiplier_columns.map(i=>i+1).join(', ');holder.append(free);
   for(const key of ['operator_compatibility','graph_compatibility']){const note=document.createElement('p');note.textContent=key.replaceAll('_',' ')+': '+JSON.stringify(round[key]);holder.append(note)}
  }};section.append(details);
 }
 if(!(result.dirac_trace||[]).length){const p=document.createElement('p');p.textContent='No full chronological round certificate stored by this adapter. Recorded origins and existing consistency expressions remain inspectable; terminal closure is not reconstructed from counts.';section.append(p)}
}

function renderFieldDeclarations(section,result){
 const declarations=result.field_declarations;if(!declarations)return;
 const note=document.createElement('p');note.className='muted';note.textContent=declarations.scope;section.append(note);
 for(const tensor of declarations.tensors){const row=document.createElement('p'),math=document.createElementNS('http://www.w3.org/1998/Math/MathML','math');math.append(mathIdentifier(tensor.name));row.append(math,document.createTextNode(' · form degree '+tensor.degree+' · '+tensor.slots.map(slot=>slot.space+' '+slot.variance).join(', ')));section.append(row)}
 if(declarations.canonical_components.length){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Declared independent canonical components · '+declarations.canonical_components.length;details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;for(const component of declarations.canonical_components){for(const key of ['coordinate','velocity','momentum']){const label=document.createElement('p');label.textContent=key;holder.append(label);appendEquationPages(holder,[component[key]])}}}};section.append(details)}
}

function renderPhaseTransitions(section,result){
 for(const transition of result.phase_space_transitions||[]){const details=document.createElement('details'),summary=document.createElement('summary'),holder=document.createElement('div');summary.textContent='Canonical frame transition · '+transition.status.replaceAll('_',' ');details.append(summary,holder);let loaded=false;details.ontoggle=()=>{if(details.open&&!loaded){loaded=true;const note=document.createElement('p');note.textContent=transition.scope;holder.append(note);appendEquationPages(holder,[...transition.equations,...(transition.hamiltonian_equations||[])])}};section.append(details)}
}


$('open-verified-ym').onclick=async()=>{
 const button=$('open-verified-ym');button.disabled=true;
 try{
  $('error').textContent='';
  const saved=validateSavedResult(await api('/api/verified/yang_mills_bf_su2'));
  const result={...saved,restored:true};render(result);addHistory(result);
  $('progress').textContent='Opened the verified saved calculation from 13 November 2026. No new analysis was run.';
 }catch(error){$('error').textContent=error.message}
 finally{button.disabled=false}
};


