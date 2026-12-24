'use strict';
// Validate saved result structure before the renderer reads it. This does not
// independently certify the mathematical claims in an imported calculation.
function validateSavedResult(value){
 const fail=message=>{throw new Error('Invalid saved result: '+message)};
 const object=(v,label)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail(label+' must be an object')};
 const string=(v,label)=>{if(typeof v!=='string')fail(label+' must be text')};
 const array=(v,label,max=5000)=>{if(!Array.isArray(v)||v.length>max)fail(label+' must be a bounded array')};
 const equation=(v,label)=>{object(v,label);string(v.text,label+'.text');string(v.mathml,label+'.mathml');if(v.mathml.length>1000000)fail('equation is too large')};
 const equations=(v,label)=>{array(v,label);v.forEach((e,i)=>equation(e,label+'['+i+']'))};
 const id=(v,label)=>{if(typeof v!=='string'||!/^\w[\w-]{0,63}$/.test(v))fail(label+' is not a valid graph identifier')};
 const graph=(v,label)=>{object(v,label);string(v.scope,label+'.scope');array(v.nodes,label+'.nodes');array(v.edges,label+'.edges',10000);array(v.unresolved,label+'.unresolved');const ids=new Set();v.nodes.forEach(n=>{object(n,'graph node');id(n.id,'node id');if(ids.has(n.id))fail('duplicate node id');ids.add(n.id);if(!Number.isInteger(n.generation)||n.generation<1||n.generation>100)fail('node generation');string(n.origin,'node origin');equation(n.equation,'node equation')});v.edges.forEach(e=>{object(e,'graph edge');id(e.source,'edge source');id(e.target,'edge target');if(!ids.has(e.source)||!ids.has(e.target))fail('edge points to an absent node');const source=v.nodes.find(n=>n.id===e.source),target=v.nodes.find(n=>n.id===e.target);if(target.generation<=source.generation)fail('graph edge must advance generation');string(e.label,'edge label')});v.unresolved.forEach(n=>{id(n,'unresolved id');if(!ids.has(n))fail('unknown unresolved node')})};
 const matrix=b=>{object(b,'brackets');if(!Number.isInteger(b.rows)||!Number.isInteger(b.columns)||b.rows<0||b.columns<0||b.rows>512||b.columns>512)fail('matrix dimensions');string(b.scope,'matrix scope');
  if(b.representation==='sparse_operator'){
   array(b.coordinates,'operator coordinates',100);if(b.coordinates.length<1)fail('operator coordinate count');b.coordinates.forEach(x=>string(x,'operator coordinate'));array(b.entries,'sparse entries',262144);const seen=new Set();
   b.entries.forEach(e=>{object(e,'operator entry');if(!Number.isInteger(e.row)||!Number.isInteger(e.column)||e.row<0||e.column<0||e.row>=b.rows||e.column>=b.columns)fail('operator index');const key=e.row+','+e.column;if(seen.has(key))fail('duplicate operator entry');seen.add(key);array(e.terms,'operator terms',100);e.terms.forEach(t=>{object(t,'operator term');array(t.powers,'derivative powers',100);if(t.powers.length!==b.coordinates.length||t.powers.some(p=>!Number.isInteger(p)||p<0||p>100))fail('derivative powers');equation(t.coefficient,'operator coefficient')})});
  }else{array(b.entries,'matrix entries',512);if(b.entries.length!==b.rows)fail('matrix row count');b.entries.forEach(r=>{equations(r,'matrix row');if(r.length!==b.columns)fail('matrix column count')})}
 };
 object(value,'result');if(value.schema_version!==1)fail('unsupported schema version');
 string(value.title,'title');string(value.mode,'mode');
 if(!['partial','benchmark','generic_sector'].includes(value.status))fail('unknown result status');
 object(value.input,'input');object(value.counts,'counts');
 Object.values(value.counts).forEach(v=>{if(v!==null&&typeof v!=='number'&&typeof v!=='string')fail('invalid count')});
 object(value.generations,'generations');Object.keys(value.generations).forEach(k=>{if(!/^[1-9]\d*$/.test(k))fail('generation key')});
 array(value.pending,'pending');value.pending.forEach(p=>string(p,'scope notice'));
 string(value.tex,'tex');equation(value.hamiltonian,'hamiltonian');
 equations(value.constraints,'constraints');value.constraints.forEach(c=>{if(!Number.isInteger(c.generation)||c.generation<1||c.generation>100)fail('constraint generation');string(c.origin,'constraint origin');string(c.latex,'constraint latex')});
 ['regularity','reducibility','compatibility'].forEach(key=>equations(value[key],key));
 if(value.dof_formula!==null)string(value.dof_formula,'dof formula');
 if(value.mode==='graded_affine'){
  if(value.status==='benchmark')fail('graded calculation cannot be a benchmark');
  const counts=value.counts;
  for(const key of ['configuration_even','configuration_odd','primary_even','primary_odd']){
   if(!Number.isInteger(counts[key])||counts[key]<0)fail('invalid graded component count');
  }
  const primary=value.constraints.filter(c=>c.generation===1);
  if(counts.configuration_even!==counts.primary_even||counts.configuration_odd!==counts.primary_odd||counts.primary_even+counts.primary_odd!==primary.length)fail('graded primary graph count');
  if(value.constraints.some(c=>![0,1].includes(c.parity)))fail('graded constraint parity');
  if(primary.filter(c=>c.parity===1).length!==counts.primary_odd)fail('graded primary graph parity');
  const stored=[value.constraints.filter(c=>c.parity===0).length,value.constraints.filter(c=>c.parity===1).length];
  const gradeCounts={};for(const c of value.constraints){gradeCounts[c.generation]=(gradeCounts[c.generation]||0)+1}
  if(Object.keys(gradeCounts).length!==Object.keys(value.generations).length||Object.keys(gradeCounts).some(k=>gradeCounts[k]!==value.generations[k]))fail('graded constraint generation counts');
  const continuations=['graded_linear_rounds','graded_regular_rounds','graded_differential_rounds','graded_variable_rounds'].filter(k=>Object.hasOwn(value,k));
  if(continuations.length>1)fail('ambiguous graded continuation');
  const continuation=continuations[0],hasContinuation=!!continuation;
  const differential=continuation==='graded_differential_rounds',regular=continuation==='graded_regular_rounds',variable=continuation==='graded_variable_rounds',disconnected=Object.hasOwn(value,'graded_disconnected_proof');
  if(disconnected&&hasContinuation)fail('ambiguous disconnected continuation');
  if(!hasContinuation&&!disconnected&&primary.length!==value.constraints.length)fail('unproved graded continuation');
  const equivalent=value.graded_equivalent_family_proof;
  const projectiveFull=value.graded_projective_proof?.full_classification;
  const countStored=equivalent&&Array.isArray(equivalent.retained_rows)?[0,1].map(p=>equivalent.retained_rows.filter(r=>r.parity===p).length):stored;
  const known=['first_class_even','first_class_odd','second_class_even','second_class_odd','reduced_phase_dimension_even','reduced_phase_dimension_odd'];
  if(counts.degrees_of_freedom!==null)fail('graded result cannot merge even and odd counts');
  if(value.status==='partial'){
   if([...known,'first_class','second_class','odd_canonical_pair_equivalents','bosonic_canonical_pairs'].some(k=>counts[k]!==null))fail('uncertified graded counts');
   if(Object.hasOwn(counts,'odd_dirac_dof')&&counts.odd_dirac_dof!==null)fail('uncertified odd Dirac count');
   if(Object.hasOwn(counts,'even_dirac_dof')&&counts.even_dirac_dof!==null)fail('uncertified even Dirac count');
  }else{
   if(known.some(k=>!Number.isInteger(counts[k])||counts[k]<0)||value.certification?.closure!=='proved')fail('graded count certificate');
   for(const [i,p] of ['even','odd'].entries()){
    if(counts['first_class_'+p]+counts['second_class_'+p]!==countStored[i])fail('graded class dimensions');
    if(counts['reduced_phase_dimension_'+p]!==2*counts['configuration_'+p]-2*counts['first_class_'+p]-counts['second_class_'+p])fail('graded phase dimension');
   }
   if(((differential||variable||disconnected)?counts.bosonic_canonical_pairs!==null:(!Number.isInteger(counts.bosonic_canonical_pairs)||counts.bosonic_canonical_pairs*2!==counts.reduced_phase_dimension_even))||counts.first_class!==counts.first_class_even+counts.first_class_odd||counts.second_class!==counts.second_class_even+counts.second_class_odd)fail('graded summary dimensions');
   const even=counts.reduced_phase_dimension_even,evenHalf=even%2===0?String(even/2):String(even)+'/2';
   if((differential||variable||disconnected||Object.hasOwn(counts,'even_dirac_dof'))&&counts.even_dirac_dof!==evenHalf)fail('even Dirac count disagrees with phase dimension');
   const odd=counts.reduced_phase_dimension_odd;
   const half=odd%2===0?String(odd/2):String(odd)+'/2';
   if(counts.odd_canonical_pair_equivalents!==half)fail('legacy odd half-dimension disagrees');
   if(Object.hasOwn(counts,'odd_dirac_dof')&&counts.odd_dirac_dof!==half)fail('odd Dirac count disagrees with phase dimension');
  }
  if(value.summary_metrics){
   const seen=new Set();
   for(const metric of value.summary_metrics){
    if(seen.has(metric.key)||!Object.hasOwn(counts,metric.key)||metric.value!==counts[metric.key])fail('graded summary metric disagrees with count');
    seen.add(metric.key);
   }
   if(Object.hasOwn(counts,'odd_dirac_dof')&&['reduced_phase_dimension_odd','odd_dirac_dof','reduced_phase_dimension_even',Object.hasOwn(counts,'even_dirac_dof')?'even_dirac_dof':'bosonic_canonical_pairs'].some(key=>!seen.has(key)))fail('missing parity-resolved dimension metric');
  }
  array(value.graded_canonical_components,'graded canonical components',512);
  if(value.graded_canonical_components.length!==primary.length)fail('graded canonical component coverage');
  let odd=0;
  for(const component of value.graded_canonical_components){
   object(component,'graded canonical component');
   if(![0,1].includes(component.parity))fail('graded component parity');
   odd+=component.parity;
   for(const key of ['coordinate','velocity','momentum','legendre_momentum'])equation(component[key],key);
  }
  if(odd!==counts.configuration_odd)fail('graded component parity coverage');
  if(disconnected){
   const proof=value.graded_disconnected_proof;object(proof,'disconnected source proof');
   if(!/^[a-f0-9]{64}$/.test(proof.source_sha256)||typeof proof.stabilized!=='boolean')fail('disconnected source binding');
   array(proof.blocks,'disconnected blocks',512);if(proof.blocks.length<2)fail('disconnected source partition');
   const usedQ=new Set(),usedC=new Set(),totals=[[0,0],[0,0],[0,0]];
   let incomplete=false;
   for(const b of proof.blocks){
    object(b,'source block');array(b.coordinate_indices,'block coordinates',512);array(b.constraint_indices,'block constraints',5000);
    if(!b.coordinate_indices.length||typeof b.completed!=='boolean'||(incomplete&&b.completed))fail('disconnected block status');
    if(!b.completed)incomplete=true;
    const qset=new Set(b.coordinate_indices),cset=new Set(b.constraint_indices),np=[0,0],nc=[0,0];
    if(qset.size!==b.coordinate_indices.length||cset.size!==b.constraint_indices.length)fail('duplicate component entries');
    for(const i of qset){if(!Number.isInteger(i)||i<0||i>=primary.length||usedQ.has(i)||!cset.has(i))fail('coordinate component coverage');usedQ.add(i);np[value.graded_canonical_components[i].parity]++}
    for(const i of cset){if(!Number.isInteger(i)||i<0||i>=value.constraints.length||usedC.has(i)||(i<primary.length&&!qset.has(i)))fail('constraint component coverage');usedC.add(i);nc[value.constraints[i].parity]++}
    array(b.rounds,'block stability rounds',132);let tested=qset.size;let extra=b.constraint_indices.filter(i=>i>=primary.length);
    if((b.source_sha256!==null&&!/^[a-f0-9]{64}$/.test(b.source_sha256))||(b.rounds.length&&b.source_sha256===null))fail('block action digest');
    for(const [j,r] of b.rounds.entries()){
     if(r.round!==j+1||r.tested_constraints!==tested||r.original_multiplier_columns!==qset.size||typeof r.split_complete!=='boolean')fail('block round coverage');
     for(const k of ['sources','new_constraints','compatibility','residuals'])equations(r[k],'block '+k);
     if(r.sources.length!==tested||r.compatibility.length!==r.residuals.length)fail('block source coverage');
     let n=r.new_constraints.length,ix=extra.splice(0,n);
     if(ix.length!==n||ix.some((v,i)=>value.constraints[v].generation!==j+2||value.constraints[v].text!==r.new_constraints[i].text))fail('block new constraint provenance');
     tested+=n;
    }
    if(tested!==cset.size||extra.length)fail('block constraint count');
    array(b.terminal_sectors,'block terminal sectors',2);
    if(b.completed){
     if(!b.rounds.length||!b.rounds.at(-1).split_complete||b.rounds.at(-1).new_constraints.length||b.terminal_sectors.length!==2)fail('block terminal proof');
     b.terminal_sectors.forEach((v,i)=>{
      if(v.parity!==i||['constraint_rank','bracket_rank','gauge_rank','pullback_rank'].some(k=>!Number.isInteger(v[k])||v[k]<0)||v.constraint_rank!==nc[i]||v.gauge_rank+v.bracket_rank!==nc[i]||v.pullback_rank!==2*np[i]-2*v.gauge_rank-v.bracket_rank)fail('block parity rank identity');
      totals[0][i]+=v.gauge_rank;totals[1][i]+=v.bracket_rank;totals[2][i]+=v.pullback_rank;
     });
    }else if(b.terminal_sectors.length)fail('incomplete block has rank certificate');
   }
   if(usedQ.size!==primary.length||usedC.size!==value.constraints.length)fail('disconnected source coverage');
   if(value.status==='generic_sector'){
    if(incomplete||!proof.stabilized||value.certification?.level!=='exact_disconnected_differential_dirac_closure')fail('disconnected terminal chart');
    for(const [i,p] of ['even','odd'].entries()){
     if(totals[0][i]!==counts['first_class_'+p]||totals[1][i]!==counts['second_class_'+p]||totals[2][i]!==counts['reduced_phase_dimension_'+p])fail('disconnected aggregate rank mismatch');
    }
    object(proof.witness,'joint chart witness');equations(proof.witness.reduced_guards,'joint guards');equations(proof.witness.guard_values,'joint guard values');
    if(proof.witness.reduced_guards.length!==proof.witness.guard_values.length||proof.witness.guard_values.some(v=>v.text==='0'))fail('disconnected joint guards');
    array(proof.witness.body_point,'joint body point');proof.witness.body_point.forEach(p=>{equation(p.variable,'body variable');equation(p.value,'body value')});
    array(proof.witness.field_profiles,'joint field profiles');proof.witness.field_profiles.forEach(p=>{equation(p.field,'field');equation(p.profile,'profile')});
    array(proof.normalized_graph,'joint normalized graph');if(proof.normalized_graph.length!==value.constraints.length)fail('joint graph coverage');
    for(const r of proof.normalized_graph){equation(r.target,'graph target');equation(r.rhs,'graph rhs')}
   }else if(proof.witness!==null||proof.normalized_graph!==null)fail('partial disconnected result has joint certificate');
  }
  if(value.graded_graph_replay){
   const graph=value.graded_graph_replay;
   object(graph,'graded graph replay');
   if(value.status!=='partial'||value.certification?.closure!=='not proved')fail('uncertified graded graph promoted');
   for(const k of ['action_sha256','raw_input_sha256','checkpoint_sha256'])if(typeof graph[k]!=='string'||!/^([a-f0-9]{64})$/.test(graph[k]))fail('graded graph source digest');
   for(const k of ['primary_rank_by_parity','secondary_pivot_rank_by_parity']){
    array(graph[k],k,2);if(graph[k].length!==2||graph[k].some(x=>!Number.isInteger(x)||x<0))fail('graded graph rank');
   }
   if(graph.primary_rank_by_parity[0]!==counts.primary_body_rank_even||graph.primary_rank_by_parity[1]!==counts.primary_body_rank_odd)fail('graded graph primary rank');
   for(const k of ['secondary_source_rows','projected_compatibility_rows'])if(!Number.isInteger(graph[k])||graph[k]<0)fail('graded graph row count');
   const sum=a=>a.reduce((x,y)=>x+y,0);
   if(graph.secondary_source_rows!==primary.length-sum(graph.primary_rank_by_parity)||graph.projected_compatibility_rows!==graph.secondary_source_rows-sum(graph.secondary_pivot_rank_by_parity))fail('graded graph partition');
   equations(graph.guards,'graded graph guards');
   if(graph.projected_conditions){
    equations(graph.projected_conditions,'graded projected conditions');
    if(graph.projected_conditions.length!==graph.projected_compatibility_rows||!/^[a-f0-9]{64}$/.test(graph.projected_sha256))fail('graded projected coverage');
    array(graph.unit_graph_source_rows,'graded unit row ids');const ids=new Set(graph.unit_graph_source_rows);
    if(ids.size!==graph.unit_graph_source_rows.length||[...ids].some(x=>!Number.isInteger(x)||x<0||x>=graph.secondary_source_rows))fail('graded unit row provenance');
   }
  }
  if(hasContinuation){
   const rounds=value[continuation];array(rounds,'graded stability rounds',132);
   let tested=primary.length;
   const strings=(xs,label,n)=>{array(xs,label,512);if(xs.length!==n||xs.some(x=>typeof x!=='string'))fail(label+' shape')};
   rounds.forEach((round,i)=>{
    object(round,'graded round');
    if(round.round!==i+1||round.tested_constraints!==tested||round.original_primary_multiplier_columns!==primary.length)fail('graded round source coverage');
    equations(round.sources,'graded round sources');equations(round.new_constraints,'graded new constraints');
    if(round.sources.length!==tested)fail('graded round source count');
    const next=value.constraints.slice(tested,tested+round.new_constraints.length);
    if(next.length!==round.new_constraints.length||next.some((c,j)=>c.generation!==i+2||c.text!==round.new_constraints[j].text))fail('graded round constraint provenance');
    const old=tested;tested+=round.new_constraints.length;
    if(variable){
     for(const k of ['reduced_sources','compatibility','compatibility_residuals','multiplier_particular_flow','multiplier_residual'])equations(round[k],k);
     if(round.reduced_sources.length!==old||round.multiplier_residual.length!==old||round.multiplier_particular_flow.length!==primary.length||round.compatibility.length!==round.compatibility_residuals.length)fail('variable differential source coverage');
     array(round.zero_rows,'exact zero rows');if(new Set(round.zero_rows).size!==round.zero_rows.length||round.zero_rows.some(j=>!Number.isInteger(j)||j<0||j>=old)||(!round.projective&&round.zero_rows.length!==round.compatibility.length))fail('variable zero row coverage');
     const piv=round.unit_pivots_by_parity;
     if(!Array.isArray(piv)||piv.length!==2||piv.some(x=>!Number.isInteger(x)||x<0))fail('variable pivot rank');
     const r=piv[0]+piv[1];if(r>Math.min(old,primary.length)||typeof round.split_complete!=='boolean'||!Array.isArray(round.residual_shape)||round.residual_shape.length!==2||round.residual_shape[0]!==old-r||round.residual_shape[1]!==primary.length-r)fail('variable split dimensions');
     if(round.split_complete&&round.zero_rows.length!==old-r)fail('complete split zero rows');
     if(round.projective){
      const p=round.projective;object(p,'projective round');string(p.scope,'projective scope');equations(p.guards,'projective guards');
      if(round.split_complete||round.compatibility.length!==old)fail('projective compatibility coverage');
      for(const [key,n,m] of [['generalized_inverse',primary.length,old],['compatibility_projector',old,old],['free_projector',primary.length,primary.length]]){
       matrix(p[key]);if(p[key].rows!==n||p[key].columns!==m)fail('projective round operator shape');
      }
      if(p.prolonged_inverses!==undefined){
       array(p.prolonged_inverses,'finite differential inverses');const usedRows=new Set(),usedCols=new Set();
       for(const b of p.prolonged_inverses){
        object(b,'finite differential inverse');equations(b.guards,'finite inverse guards');
        if(!['left','right'].includes(b.direction)||!Number.isInteger(b.discovery_order)||b.discovery_order<0||b.discovery_order>6)fail('finite inverse direction/order');
        if(['body_polynomial','body_polynomial_exterior_lift'].includes(b.coefficient_method)){if(b.discovery_order<=2||!Number.isInteger(b.polynomial_degree)||b.polynomial_degree<0||b.polynomial_degree>8)fail('finite polynomial degree')}
        else if(b.coefficient_method!=='graded_coefficient_split'||b.polynomial_degree!==null||b.discovery_order>2)fail('finite inverse coefficient method');
        if(b.coefficient_method==='body_polynomial_exterior_lift'){if(!Number.isInteger(b.exterior_corrections)||b.exterior_corrections<1||b.exterior_corrections>4)fail('finite inverse exterior corrections')}
        else if(b.exterior_corrections!==undefined&&b.exterior_corrections!==0)fail('unexpected finite inverse exterior corrections');
        for(const [key,limit,seen] of [['rows',old,usedRows],['columns',primary.length,usedCols]]){
         array(b[key],key,limit);if(!b[key].length||b[key].some(j=>!Number.isInteger(j)||j<r||j>=limit||seen.has(j))||new Set(b[key]).size!==b[key].length)fail('finite inverse residual coverage');b[key].forEach(j=>seen.add(j))
        }
        const nr=b.rows.length,nc=b.columns.length;
        if((b.direction==='right'&&nr>nc)||(b.direction==='left'&&nc>nr))fail('finite inverse direction rank bound');
        matrix(b.source);matrix(b.inverse);
        if(b.source.rows!==nr||b.source.columns!==nc||b.inverse.rows!==nc||b.inverse.columns!==nr)fail('finite inverse dimensions');
       }
      }
     }
     for(const [k,n,m] of [['original_multiplier_matrix',old,primary.length],['reduced_multiplier_matrix',old,primary.length],['normal_form',old,primary.length],['left_transform',old,old],['right_transform',primary.length,primary.length]]){
      matrix(round[k]);if(round[k].rows!==n||round[k].columns!==m)fail('variable operator frame dimensions');
     }
    }else if(regular){equations(round.compatibility_residuals,'regular compatibility residuals')}
    else{
     array(round.compatibility_witnesses,'graded round span witnesses');
     round.compatibility_witnesses.forEach(w=>strings(w,'graded row combination',tested));
     if(differential){
      strings(round.compatibility_clearers,'compatibility localization clearers',round.compatibility_witnesses.length);
      array(round.left_syzygies,'differential left syzygies',512);
      round.left_syzygies.forEach(w=>strings(w,'left syzygy',old));
      strings(round.syzygy_clearers,'syzygy localization clearers',round.left_syzygies.length);
      if(round.left_syzygies.length!==round.compatibility_witnesses.length)fail('differential candidate coverage');
     }
    }
   });
   if(tested!==value.constraints.length)fail('graded round coverage');
   const level=variable?'exact_variable_differential_dirac_closure':differential?'exact_differential_dirac_closure':regular?'exact_regular_dirac_closure':'exact_linear_dirac_closure';
   if(value.status==='generic_sector'&&!equivalent&&!projectiveFull&&(value.certification?.level!==level||!rounds.length||rounds.at(-1).new_constraints.length))fail('graded terminal closure');
  }
  if(differential){
   const proof=value.graded_differential_proof;object(proof,'differential proof');
   if(!/^[a-f0-9]{64}$/.test(proof.source_sha256))fail('differential source digest');
   array(proof.formal_symbols,'formal differential symbols',4);if(!proof.formal_symbols.length||new Set(proof.formal_symbols).size!==proof.formal_symbols.length||proof.formal_symbols.some(x=>typeof x!=='string'))fail('formal differential symbols');
   string(proof.scope,'differential proof scope');equations(proof.localization_guards,'differential localization guards');
   array(proof.terminal_sectors,'differential terminal sectors',2);
   if(value.status==='generic_sector'){
    if(proof.terminal_sectors.length!==2)fail('missing terminal differential rank');
    proof.terminal_sectors.forEach((x,i)=>{object(x,'terminal rank sector');let p=i?'odd':'even';
     if(x.parity!==i||x.constraint_rank!==stored[i]||x.bracket_rank!==counts['second_class_'+p]||x.tangent_rank!==2*counts['configuration_'+p]-stored[i]||x.gauge_rank!==counts['first_class_'+p]||x.pullback_rank!==counts['reduced_phase_dimension_'+p])fail('differential rank/count identity');
    });
   }else if(proof.terminal_sectors.length)fail('partial differential result has terminal proof');
  }
  if(variable){
   const proof=value.graded_variable_proof;object(proof,'variable differential proof');
   if(!/^[a-f0-9]{64}$/.test(proof.source_sha256))fail('variable differential source digest');
   string(proof.scope,'variable differential scope');if(typeof proof.stabilized!=='boolean')fail('variable stabilization status');
   array(proof.graph_rules,'variable graph rules');if(proof.graph_rules.length!==value.constraints.length)fail('variable graph coverage');
   proof.graph_rules.forEach((r,i)=>{object(r,'variable graph rule');for(const k of ['target','rhs','equation','source','scale','coefficient'])equation(r[k],'graph '+k);if(r.generation!==value.constraints[i].generation)fail('variable graph generation')});
   array(proof.terminal_sectors,'variable terminal sectors',2);
   if(value.status==='generic_sector'&&!equivalent&&!projectiveFull){
    if(!proof.stabilized||!value.graded_variable_rounds.at(-1)?.split_complete||proof.terminal_sectors.length!==2)fail('variable terminal stability/rank proof');
    object(proof.witness,'variable exact jet witness');array(proof.witness.body_point,'jet witness point');
    proof.witness.body_point.forEach(p=>{equation(p.variable,'body variable');equation(p.value,'body value')});
    equations(proof.witness.reduced_guards,'reduced guards');equations(proof.witness.guard_values,'guard witness values');
    if(proof.witness.reduced_guards.length!==proof.witness.guard_values.length||proof.witness.guard_values.some(v=>v.text==='0'))fail('variable guard witness');
    array(proof.witness.field_profiles,'polynomial field profiles');proof.witness.field_profiles.forEach(p=>{equation(p.field,'field');equation(p.profile,'profile')});
    array(proof.normalized_graph,'normalized graph');if(proof.normalized_graph.length!==value.constraints.length)fail('normalized graph coverage');
    proof.normalized_graph.forEach((r,i)=>{equation(r.target,'graph target');equation(r.rhs,'graph rhs');if(r.target.text!==proof.graph_rules[i].target.text)fail('normalized graph target')});
    proof.terminal_sectors.forEach((x,i)=>{object(x,'variable terminal rank sector');let p=i?'odd':'even';
     if(x.parity!==i||x.constraint_rank!==stored[i]||x.bracket_rank!==counts['second_class_'+p]||x.tangent_rank!==2*counts['configuration_'+p]-stored[i]||x.gauge_rank!==counts['first_class_'+p]||x.pullback_rank!==counts['reduced_phase_dimension_'+p])fail('variable terminal rank/count identity');
    });
    object(proof.terminal_frames,'variable terminal frames');
    const n=2*primary.length,k=value.constraints.length,t=n-k,g=counts.first_class;
    for(const [key,nr,nc] of [['constraint_jacobian',k,n],['tangent',n,t],['gauge',n,g],['pullback',t,t],['pullback_null_frame',t,g],['gauge_kernel_isomorphism',g,g]]){
     const f=proof.terminal_frames[key];matrix(f);if(f.rows!==nr||f.columns!==nc)fail('variable terminal frame shape');
    }
   }else if(proof.witness!==null||proof.terminal_sectors.length||proof.terminal_frames!==null)fail('partial variable differential result has terminal rank');
  }
  if(equivalent){
   const f=equivalent;object(f,'equivalent family proof');string(f.scope,'equivalent scope');
   if(!variable||f.source_sha256!==value.graded_variable_proof.source_sha256)fail('equivalent original source binding');
   equations(f.original_rows,'original family');equations(f.retained_rows,'retained family');
   const expected=[...primary,...value.graded_variable_rounds.flatMap(r=>r.compatibility)];
   if(f.original_rows.length!==expected.length||f.original_rows.some((r,i)=>r.text!==expected[i].text||![0,1].includes(r.parity)))fail('equivalent original ledger coverage');
   if(f.retained_rows.some(r=>![0,1].includes(r.parity)))fail('equivalent retained parity');
   const targets=new Set();for(const r of f.retained_rows){equation(r.target,'equivalent target');equation(r.rhs,'equivalent rhs');if(targets.has(r.target.text))fail('duplicate equivalent target');targets.add(r.target.text)}
   object(f.witness,'equivalent chart');equations(f.witness.reduced_guards,'equivalent guards');equations(f.witness.guard_values,'equivalent guard values');
   if(f.witness.reduced_guards.length!==f.witness.guard_values.length||f.witness.guard_values.some(v=>v.text==='0'))fail('equivalent chart guard');
   array(f.witness.body_point,'equivalent body point');f.witness.body_point.forEach(p=>{equation(p.variable,'body variable');equation(p.value,'body value')});
   array(f.witness.field_profiles,'equivalent profiles');f.witness.field_profiles.forEach(p=>{equation(p.field,'field');equation(p.profile,'profile')});
   const n=2*primary.length,k=f.original_rows.length,m=f.retained_rows.length;
   object(f.frames,'equivalent family frames');
   for(const [key,nr,nc] of [['forward',k,m],['reverse',m,k],['relation_projector',k,k],['original_frechet',k,n],['retained_frechet',m,n],['original_bracket',k,k],['retained_bracket',m,m],['arbitrary_phase_flow',n,primary.length]]){
    const a=f.frames[key];matrix(a);if(a.rows!==nr||a.columns!==nc)fail('equivalent frame shape');
   }
   array(f.terminal_sectors,'equivalent terminal sectors',2);
   if(value.status==='generic_sector'){
    if(value.certification?.level!=='exact_equivalent_family_dirac_closure'||f.terminal_sectors.length!==2)fail('equivalent terminal certificate');
    f.terminal_sectors.forEach((s,i)=>{const p=i?'odd':'even';if(s.parity!==i||s.constraint_rank!==countStored[i]||s.bracket_rank!==counts['second_class_'+p]||s.gauge_rank!==counts['first_class_'+p]||s.tangent_rank!==2*counts['configuration_'+p]-s.constraint_rank||s.pullback_rank!==counts['reduced_phase_dimension_'+p])fail('equivalent terminal rank/count identity')});
   }else if(f.terminal_sectors.length)fail('partial equivalent result has terminal ranks');
  }
  if(value.graded_projective_proof){
   const p=value.graded_projective_proof;
   object(p,'projective terminal proof');string(p.scope,'projective terminal scope');
   if(!variable||p.module_closure!=='proved'||p.ordinary_physical_dof!==null)fail('projective terminal proof scope');
   if(projectiveFull){
    if(value.status!=='generic_sector'||value.certification?.closure!=='proved'||value.certification?.level!=='exact_projective_full_dirac_closure'||!p.free_quotient)fail('independent projective class certificate missing');
   }else if(value.status!=='partial'||value.certification?.closure!=='not proved')fail('projective module rank promoted to physical count');
   if(p.source_sha256!==value.graded_variable_proof.source_sha256||!value.graded_variable_rounds.length||value.graded_variable_rounds.at(-1).new_constraints.length)fail('projective source coverage');
   object(p.witness,'projective exact jet witness');
   array(p.witness.body_point,'projective jet witness point');
   p.witness.body_point.forEach(q=>{equation(q.variable,'body variable');equation(q.value,'body value')});
   equations(p.witness.reduced_guards,'projective reduced guards');equations(p.witness.guard_values,'projective guard values');
   if(p.witness.reduced_guards.length!==p.witness.guard_values.length||p.witness.guard_values.some(v=>v.text==='0'))fail('projective guard witness');
   array(p.witness.field_profiles,'projective field profiles');
   p.witness.field_profiles.forEach(q=>{equation(q.field,'field');equation(q.profile,'profile')});
   array(p.sectors,'projective rank sectors',2);if(p.sectors.length!==2)fail('projective parity coverage');
   const half=n=>n%2===0?String(n/2):String(n)+'/2';
   p.sectors.forEach((s,i)=>{
    object(s,'projective rank sector');const q=i?'odd':'even';
    for(const k of ['constraint_rank','tangent_rank','bracket_free_image_rank','gauge_kernel_stable_rank','reduced_module_stable_rank'])if(!Number.isInteger(s[k])||s[k]<0)fail('projective nonnegative ranks');
    if(s.parity!==i||s.constraint_rank!==stored[i]||s.tangent_rank!==2*counts['configuration_'+q]-stored[i]||s.gauge_kernel_stable_rank!==s.constraint_rank-s.bracket_free_image_rank||s.reduced_module_stable_rank!==s.tangent_rank-s.gauge_kernel_stable_rank||s.stable_half_dimension!==half(s.reduced_module_stable_rank))fail('projective stable rank identity');
   });
   const n=2*primary.length,k=value.constraints.length,t=n-k,b=p.sectors.reduce((a,s)=>a+s.bracket_free_image_rank,0);
   equations(p.particular_phase_flow,'projective particular phase flow');if(p.particular_phase_flow.length!==n)fail('projective flow coverage');
   object(p.frames,'projective terminal frames');
   for(const [key,nr,nc] of [['constraint_jacobian',k,n],['graph_tangent',n,t],['bracket_image',k,b],['bracket_image_projection',b,k],['gauge_projector',t,t],['reduced_module_projector',t,t],['presymplectic',t,t],['arbitrary_projected_phase_flow',n,primary.length]]){
    const f=p.frames[key];matrix(f);if(f.rows!==nr||f.columns!==nc)fail('projective terminal frame shape');
   }
   if(p.free_quotient){
    const f=p.free_quotient;object(f,'free quotient proof');string(f.scope,'free quotient scope');
    if(!Array.isArray(f.rank_by_parity)||f.rank_by_parity.length!==2||f.rank_by_parity.some((v,i)=>v!==p.sectors[i].reduced_module_stable_rank))fail('free quotient rank disagrees with stable rank');
    const d=f.rank_by_parity.reduce((a,b)=>a+b,0);
    object(f.witness,'free quotient guard witness');
    array(f.witness.body_point,'free quotient point');
    f.witness.body_point.forEach(q=>{equation(q.variable,'body variable');equation(q.value,'body value')});
    equations(f.witness.reduced_guards,'free quotient reduced guards');equations(f.witness.guard_values,'free quotient guard values');
    if(f.witness.reduced_guards.length!==f.witness.guard_values.length||f.witness.guard_values.some(v=>v.text==='0'))fail('free quotient guard witness');
    array(f.witness.field_profiles,'free quotient profiles');
    f.witness.field_profiles.forEach(q=>{equation(q.field,'field');equation(q.profile,'profile')});
    object(f.frames,'free quotient frames');
    for(const [key,nr,nc] of [['quotient_frame',t,d],['quotient_projection',d,t],['reduced_form',d,d],['reduced_form_inverse',d,d]]){
     const m=f.frames[key];matrix(m);if(m.rows!==nr||m.columns!==nc)fail('free quotient frame shape');
    }
   }
  }
  if(projectiveFull){
   const f=projectiveFull,p=value.graded_projective_proof;
   object(f,'independent projective classification');string(f.scope,'full classification scope');
   for(const [key,prefix,stableKey] of [['first_class_by_parity','first_class_','gauge_kernel_stable_rank'],['second_class_by_parity','second_class_','bracket_free_image_rank'],['phase_dimensions_by_parity','reduced_phase_dimension_','reduced_module_stable_rank']]){
    array(f[key],key,2);if(f[key].length!==2||f[key].some((v,i)=>v!==counts[prefix+(i?'odd':'even')]||v!==p.sectors[i][stableKey]))fail('full projective parity/class rank identity');
   }
   const n=2*primary.length,k=value.constraints.length,t=n-k,g=counts.first_class,b=counts.second_class;
   equations(f.transformed_constraints,'independently transformed constraints');
   if(f.transformed_constraints.length!==k||f.transformed_constraints.some((c,i)=>![0,1].includes(c.parity)||c.class!==(i<g?'first':'second')))fail('full projective transformed constraint coverage');
   for(const i of [0,1])if(f.transformed_constraints.slice(0,g).filter(c=>c.parity===i).length!==f.first_class_by_parity[i]||f.transformed_constraints.slice(g).filter(c=>c.parity===i).length!==f.second_class_by_parity[i])fail('full projective class parity coverage');
   object(f.witness,'full projective witness');equations(f.witness.reduced_guards,'full projective guards');equations(f.witness.guard_values,'full projective guard values');
   if(f.witness.reduced_guards.length!==f.witness.guard_values.length||f.witness.guard_values.some(v=>v.text==='0'))fail('full projective guard witness');
   array(f.witness.body_point,'full projective witness point');f.witness.body_point.forEach(q=>{equation(q.variable,'body variable');equation(q.value,'body value')});
   array(f.witness.field_profiles,'full projective profiles');f.witness.field_profiles.forEach(q=>{equation(q.field,'field');equation(q.profile,'profile')});
   array(f.actual_null_completion,'actual null completion');const used=new Set();for(const v of f.actual_null_completion){object(v,'actual null completion block');for(const key of ['rows','columns','actual_null_columns']){array(v[key],key,k);if(new Set(v[key]).size!==v[key].length||v[key].some(j=>!Number.isInteger(j)||j<0||j>=k))fail('actual null block index')}if(v.rows.length!==v.actual_null_columns.length||v.actual_null_columns.some(j=>used.has(j)||v.columns.includes(j)))fail('actual null completion coverage');v.actual_null_columns.forEach(j=>used.add(j))}
   object(f.frames,'full projective frames');for(const [key,nr,nc] of [['constraint_transformation',k,k],['constraint_inverse',k,k],['constraint_kernel',k,g],['constraint_kernel_projection',g,k],['gauge_frame',t,g],['gauge_projection',g,t],['transformed_bracket',k,k],['second_class_bracket',b,b],['second_class_inverse',b,b]]){const m=f.frames[key];matrix(m);if(m.rows!==nr||m.columns!==nc)fail('full projective frame shape')}
  }
  if(regular){
   const proof=value.graded_regular_proof;object(proof,'regular proof');
   if(!/^[a-f0-9]{64}$/.test(proof.source_sha256))fail('regular source digest');
   array(proof.graph_rules,'regular graph rules');if(proof.graph_rules.length!==value.constraints.length)fail('regular graph coverage');
   proof.graph_rules.forEach((r,i)=>{object(r,'regular graph rule');equation(r.target,'graph target');equation(r.rhs,'graph rhs');equation(r.equation,'graph equation');if(r.generation!==value.constraints[i].generation)fail('graph generation')});
   if(value.status==='generic_sector'){
    object(proof.witness,'regular chart witness');array(proof.witness.body_point,'regular chart point');
    proof.witness.body_point.forEach(p=>{equation(p.variable,'point variable');equation(p.value,'point value')});
    equations(proof.witness.guard_values,'regular guard values');
    if(!Array.isArray(proof.witness.bracket_ranks)||proof.witness.bracket_ranks.length!==2||proof.witness.bracket_ranks[0]!==counts.second_class_even||proof.witness.bracket_ranks[1]!==counts.second_class_odd)fail('regular chart witness rank');
   }else if(proof.witness!==null)fail('partial regular result has a terminal witness');
  }
  if(value.graded_jet_graph){
   const jet=value.graded_jet_graph, graph=value.graded_graph_replay;object(jet,'jet graph');
   if(!graph||value.status!=='partial'||jet.action_sha256!==graph.action_sha256||jet.projection_sha256!==graph.projected_sha256||!/^[a-f0-9]{64}$/.test(jet.source_sha256))fail('jet graph source binding');
   if(jet.source_rows!==graph.secondary_source_rows+graph.projected_compatibility_rows||!Number.isInteger(jet.processed_rows)||jet.processed_rows<0||jet.processed_rows>jet.source_rows)fail('jet graph row coverage');
   const key=id=>{if(!Array.isArray(id)||id.length!==2||!['secondary','compatibility'].includes(id[0])||!Number.isInteger(id[1])||id[1]<0||id[1]>=(id[0]==='secondary'?graph.secondary_source_rows:graph.projected_compatibility_rows))fail('jet graph row id');return id.join(':')};
   array(jet.rules,'exact jet rules');const used=new Set();for(const r of jet.rules){const k=key(r.source_id);if(used.has(k))fail('duplicate jet source rule');used.add(k);equation(r.target,'jet target');equation(r.rhs,'jet rhs')}
   array(jet.results,'jet reductions');if(jet.results.length!==jet.processed_rows)fail('jet reduction coverage');
   jet.results.forEach((r,i)=>{const expected=i<graph.secondary_source_rows?['secondary',i]:['compatibility',i-graph.secondary_source_rows];if(key(r.source_id)!==key(expected))fail('jet row order');equation(r.reduced,'jet residual');if(typeof r.strong_zero!=='boolean'||(r.unsupported!==null&&typeof r.unsupported!=='string')||(used.has(key(r.source_id))&&(!r.strong_zero||r.unsupported!==null)))fail('jet row proof status')});
  }

  if(value.graded_residual_membership){
   const mem=value.graded_residual_membership,jet=value.graded_jet_graph;object(mem,'graded residual membership');
   if(!jet||value.status!=='partial'||jet.processed_rows!==jet.source_rows||mem.source_rows!==jet.source_rows||mem.upstream_sha256!==jet.source_sha256||!/^[a-f0-9]{64}$/.test(mem.source_sha256))fail('residual membership graph binding');
   const key=id=>{if(!Array.isArray(id)||id.length!==2||!['secondary','compatibility'].includes(id[0])||!Number.isInteger(id[1])||id[1]<0)fail('residual source id');return id.join(':')};
   const nonzero=new Set(jet.results.filter(r=>!r.strong_zero).map(r=>key(r.source_id)));
   for(const k of ['seed_ids','target_ids','retained_ids']){array(mem[k],k);if(new Set(mem[k].map(key)).size!==mem[k].length||mem[k].some(id=>!nonzero.has(key(id))))fail('residual ledger coverage')}
   const seeds=new Set(mem.seed_ids.map(key)),targets=new Set(mem.target_ids.map(key));
   if([...seeds].some(k=>targets.has(k))||seeds.size+targets.size!==nonzero.size)fail('residual seed/target partition');
   array(mem.witnesses,'membership witnesses');if(mem.witnesses.length>mem.target_ids.length)fail('membership witness coverage');
   const proved=new Set();
   mem.witnesses.forEach((w,i)=>{object(w,'membership witness');let k=key(w.target_id);if(k!==key(mem.target_ids[i]))fail('membership witness order');string(w.status,'membership status');array(w.terms,'membership terms');equations(w.guards,'membership guards');
    if(w.status==='proved'){proved.add(k);for(const t of w.terms){if(!seeds.has(key(t.seed_id)))fail('nonseed membership witness');array(t.axes,'prolongation axes');if(t.axes.some(x=>!Number.isInteger(x)||x<0))fail('invalid prolongation');equation(t.coefficient,'membership coefficient')}}
    else if(w.terms.length||w.guards.length)fail('unproved membership witness has proof terms');
   });
   if(mem.retained_ids.length!==nonzero.size-proved.size||mem.retained_ids.some(id=>proved.has(key(id))))fail('residual retained coverage');
   if(value.graded_affine_incidence){
    const inc=value.graded_affine_incidence;object(inc,'affine incidence');
    if(mem.witnesses.length!==mem.target_ids.length||inc.source_rows!==mem.retained_ids.length||inc.upstream_sha256!==mem.source_sha256||!/^[a-f0-9]{64}$/.test(inc.source_sha256))fail('affine incidence source binding');
    const retained=new Set(mem.retained_ids.map(key));const covered=new Set();const targetNames=new Set();
    array(inc.blocks,'conditional affine blocks');if(!Number.isInteger(inc.candidate_count)||inc.candidate_count<inc.blocks.length)fail('affine block coverage');
    for(const b of inc.blocks){object(b,'conditional block');if(![0,1].includes(b.parity))fail('affine parity');array(b.candidate_row_ids,'candidate rows');array(b.selected_row_ids,'selected rows');equations(b.candidate_targets,'candidate targets');equations(b.selected_targets,'selected targets');
     const candidates=new Set(b.candidate_row_ids.map(key));
     if(b.candidate_row_ids.some(id=>!retained.has(key(id)))||b.selected_row_ids.length!==b.selected_targets.length)fail('affine graph selection');
     for(const id of b.selected_row_ids){const k=key(id);if(!candidates.has(k)||covered.has(k))fail('duplicate or invalid affine row');covered.add(k)}
     for(const q of b.selected_targets){if(targetNames.has(q.text)||!b.candidate_targets.some(r=>r.text===q.text))fail('duplicate or invalid affine target');targetNames.add(q.text)}
     if(b.status==='conditional_graph'){equation(b.minor_guard,'conditional minor guard');string(b.sample_minor,'sampled exact minor');if(!b.selected_row_ids.length||b.sample_minor==='0')fail('empty or zero conditional minor')}
     else if(b.selected_row_ids.length||b.minor_guard!==null||b.sample_minor!==null)fail('uncertified affine graph');
    }
    array(inc.graph_row_ids,'graph row ids');array(inc.surplus_ids,'surplus ids');
    if(inc.graph_row_ids.length!==covered.size||new Set(inc.graph_row_ids.map(key)).size!==covered.size||inc.graph_row_ids.some(id=>!covered.has(key(id)))||inc.surplus_ids.length!==retained.size-covered.size||new Set(inc.surplus_ids.map(key)).size!==inc.surplus_ids.length||inc.surplus_ids.some(id=>!retained.has(key(id))||covered.has(key(id))))fail('affine retained row partition');
   }
  }else if(value.graded_affine_incidence)fail('affine incidence without residual membership');


  if(value.graded_affine_solutions){
   const a=value.graded_affine_solutions,inc=value.graded_affine_incidence;
   object(a,'affine explicit solution ledger');
   if(!inc||value.status!=='partial'||a.source_sha256!==inc.source_sha256||!/^[a-f0-9]{64}$/.test(a.solution_sha256)||typeof a.complete!=='boolean'||inc.blocks.length!==inc.candidate_count)fail('affine solution ledger binding');
   const indices=inc.blocks.map((b,i)=>b.status==='conditional_graph'?i:-1).filter(i=>i>=0);
   array(a.block_indices,'affine solved-block indices');array(a.records,'explicit block records');
   if(JSON.stringify(a.block_indices)!==JSON.stringify(indices)||a.records.length>indices.length)fail('affine solution ledger coverage');
   const explicit=new Map();
   for(const [i,r] of a.records.entries()){
    if(r.block_index!==indices[i]||typeof r.finished!=='boolean'||(i<a.records.length-1&&!r.finished))fail('affine solution block order');
    const b=inc.blocks[r.block_index];array(r.searches,'coefficient search records',3);array(r.rules,'explicit rules');equations(r.guards,'explicit guards');
    for(const [j,p] of r.searches.entries()){
     if(p.method!==['polynomial','fraction_free','rational'][j]||!Number.isInteger(p.monomials)||!Number.isInteger(p.processed)||p.processed<0||p.processed>p.monomials||typeof p.proved!=='boolean')fail('coefficient search coverage');
     array(p.statuses,'coefficient statuses');if(p.statuses.length!==p.processed||(p.proved&&(p.monomials!==p.processed||p.statuses.some(v=>v!=='proved'))))fail('coefficient proof coverage');
    }
    if(['polynomial','fraction_free','rational'].includes(r.status)){
     if(!r.finished||!r.searches.some(p=>p.method===r.status&&p.proved)||r.rules.length!==b.selected_targets.length||r.guards.length===0)fail('missing explicit affine proof');
     for(const [j,q] of r.rules.entries()){equation(q.target,'explicit target');equation(q.value,'explicit value');if(q.target.text!==b.selected_targets[j].text)fail('explicit target coverage')}
     if(r.status==='fraction_free'){equation(r.denominator,'common denominator');if(r.denominator.text==='0')fail('zero common denominator')}
     else if(r.denominator!==null)fail('unexpected common denominator');
     explicit.set(r.block_index,r);
    }else if(r.rules.length||r.guards.length||r.denominator!==null)fail('unproved affine block promoted');
   }
   if(a.complete!==(a.records.length===indices.length&&a.records.every(r=>r.finished)))fail('affine completion status');
   array(a.transport_omitted,'unexpanded transport blocks');let omitted=new Set();
   for(const r of a.transport_omitted){if(!explicit.has(r.block_index)||omitted.has(r.block_index))fail('invalid omitted transport block');omitted.add(r.block_index);string(r.reason,'transport omission')}
   if(value.graded_affine_transport){
    const t=value.graded_affine_transport;object(t,'affine graph transport');
    if(!a.complete||t.upstream_sha256!==a.solution_sha256||!/^[a-f0-9]{64}$/.test(t.source_sha256))fail('affine graph transport source binding');
    const key=x=>JSON.stringify(x),expected=[...value.graded_jet_graph.rules.map(r=>['prior_jet',r.source_id]),...value.graded_residual_membership.retained_ids.map(id=>['retained',id])];
    array(t.source_ids,'transport source ids');if(JSON.stringify(t.source_ids)!==JSON.stringify(expected))fail('transport source coverage');
    equations(t.explicit_targets,'transport explicit targets');const ts=[...explicit.entries()].filter(([i])=>!omitted.has(i)).flatMap(([_,r])=>r.rules.map(q=>q.target.text));
    if(ts.length!==t.explicit_targets.length||ts.some((v,i)=>v!==t.explicit_targets[i].text))fail('transport graph target coverage');
    array(t.prior_rule_ids,'transported prior rules');const prior=new Set(value.graded_jet_graph.rules.map(r=>key(r.source_id)));
    if(new Set(t.prior_rule_ids.map(key)).size!==t.prior_rule_ids.length||t.prior_rule_ids.some(k=>!prior.has(key(k))))fail('transport prior rule coverage');
    array(t.results,'transport result rows');if(t.results.length>expected.length)fail('transport row bound');
    for(const [i,r] of t.results.entries()){if(key(r.source_id)!==key(expected[i])||typeof r.strong_zero!=='boolean'||(r.unsupported!==null&&typeof r.unsupported!=='string'))fail('transport row identity');equation(r.value,'transport residual')}
    equations(t.guards,'transport guards');
   }
  }else if(value.graded_affine_transport)fail('transport without explicit graph proof');
  if(value.graded_joint_tangency){
   const p=value.graded_joint_tangency,t=value.graded_affine_transport,g=value.graded_graph_replay,key=x=>JSON.stringify(x);object(p,'joint active tangency');string(p.scope,'joint scope');
   if(value.status!=='partial'||!t||!g||t.results.length!==t.source_ids.length||p.upstream_sha256!==t.source_sha256||!/^[a-f0-9]{64}$/.test(p.tangency_sha256)||!/^[a-f0-9]{64}$/.test(p.source_sha256))fail('joint tangent source binding');
   for(const name of ['source_ids','active_indices','free_null_indices','new_rows','records'])array(p[name],name);equations(p.eligible_targets,'eligible null targets');
   const active=new Set(p.active_indices),free=new Set(p.free_null_indices);if(active.size!==p.active_indices.length||free.size!==p.free_null_indices.length||[...active,...free].some(n=>!Number.isInteger(n)||n<0||n>=primary.length)||[...active].some(n=>free.has(n)))fail('joint tangent indices');
   if(p.new_rows.length!==p.active_indices.length||p.new_rows.some((r,i)=>key(r.source_id)!==key(['active_graph_tangent',p.active_indices[i]])))fail('joint tangent row coverage');
   p.new_rows.forEach(r=>equation(r.value,'active graph tangent'));const expected=[...t.source_ids,...p.new_rows.map(r=>r.source_id)];if(key(p.source_ids)!==key(expected)||new Set(expected.map(key)).size!==expected.length)fail('joint source coverage');
   if(!Number.isInteger(p.anchor_count)||p.anchor_count<0||p.records.length>p.anchor_count||p.complete!==(p.records.length===p.anchor_count))fail('joint component progress');
   const all=new Set(expected.map(key)),seen=new Set();p.records.forEach((b,j)=>{
    object(b,'joint affine component');if(b.index!==j)fail('joint affine component order');array(b.source_ids,'block source rows');array(b.selected_tangent_indices,'selected joint tangent indices');
    const ids=new Set(b.source_ids.map(key));if(ids.size!==b.source_ids.length||b.source_ids.some(id=>!all.has(key(id))||seen.has(key(id))))fail('joint block source');
    if(b.affine===null){if(b.source_ids.length||b.rectangular!==null||b.selected_tangent_indices.length)fail('unproved joint block changed rows');string(b.obstruction,'joint block obstruction');return}
    for(const id of ids)seen.add(id);const a=b.affine;equations(a.targets,'joint targets');equation(a.guard,'joint affine guard');array(a.pivot_ids,'joint pivot rows');const piv=new Set(a.pivot_ids.map(key));
    if(!a.targets.length||piv.size!==a.targets.length||a.pivot_ids.some(id=>!ids.has(key(id)))||b.selected_tangent_indices.length>a.targets.length||new Set(b.selected_tangent_indices).size!==b.selected_tangent_indices.length||b.selected_tangent_indices.some(n=>!Number.isInteger(n)||n<0||n>=primary.length))fail('joint affine pivot coverage');
    if(b.rectangular!==null){const r=b.rectangular;object(r,'rectangular equivalence');if(!/^[a-f0-9]{64}$/.test(r.source_sha256))fail('rectangular proof source digest');equation(r.complementary_guard,'complementary determinant');equations(r.coefficient_guards,'rectangular coefficient guards');array(r.compatibility_rows,'rectangular residuals');
     const surplus=b.source_ids.filter(id=>!piv.has(key(id)));if(key(r.compatibility_rows.map(v=>v.source_id))!==key(surplus))fail('rectangular complement row coverage');
     r.compatibility_rows.forEach(v=>{equation(v.value,'exact compatibility');equations(v.multipliers,'kernel multipliers');if(v.multipliers.length!==b.source_ids.length)fail('rectangular kernel width')});}
   });
  }
  if(value.graded_joint_graph_continuation){
   const p=value.graded_joint_graph_continuation,j=value.graded_joint_tangency,key=x=>JSON.stringify(x);object(p,'joint downstream graph');string(p.scope,'joint graph scope');
   if(!j||!j.complete||p.upstream_sha256!==j.source_sha256||!/^[a-f0-9]{64}$/.test(p.source_sha256)||key(p.source_ids)!==key(j.source_ids))fail('joint graph source binding');
   equations(p.guards,'joint original guards');equations(p.projected_guards,'joint projected guards');array(p.records,'joint graph blocks');array(p.results,'joint graph rows');
   if(p.records.length>j.records.length||p.results.length>p.source_ids.length||p.transport_complete!==(p.records.length===j.records.length&&p.results.length===p.source_ids.length)||p.complete&&!p.transport_complete)fail('joint graph coverage');
   if(p.transport_complete?!/^[a-f0-9]{64}$/.test(p.transport_sha256):p.transport_sha256!==null)fail('joint graph transport digest');
   p.records.forEach((b,i)=>{const a=j.records[i].affine;if(b.index!==i)fail('joint graph order');array(b.pivot_ids,'joint graph pivots');array(b.rules,'joint graph rules');
    if(b.obstruction!==null){string(b.obstruction,'joint graph obstruction');if(b.pivot_ids.length||b.rules.length)fail('unproved joint graph rules');return}
    if(!a||key(b.pivot_ids)!==key(a.pivot_ids)||b.rules.length!==a.targets.length)fail('joint pivot coverage');b.rules.forEach((r,k)=>{equation(r.target,'joint rule target');equation(r.value,'joint rule value');if(key(r.target)!==key(a.targets[k]))fail('joint rule target binding')});
   });
   p.results.forEach((r,i)=>{if(key(r.source_id)!==key(p.source_ids[i]))fail('joint graph original row order');equation(r.value,'joint graph transported row');if(typeof r.strong_zero!=='boolean'||(r.unsupported!==null&&typeof r.unsupported!=='string'))fail('joint graph row status')});
   if(p.membership!==null){const m=p.membership;if(!p.transport_complete||m.upstream_sha256!==p.transport_sha256||!/^[a-f0-9]{64}$/.test(m.source_sha256))fail('joint membership source');for(const n of ['seed_ids','target_ids','witnesses','retained_ids'])array(m[n],n);
    const good=new Set(p.results.filter(r=>!r.strong_zero&&r.unsupported===null).map(r=>key(r.source_id))),seeds=new Set(m.seed_ids.map(key)),targets=new Set(m.target_ids.map(key));
    if(seeds.size!==m.seed_ids.length||targets.size!==m.target_ids.length||[...seeds,...targets].some(k=>!good.has(k))||[...targets].some(k=>seeds.has(k))||m.witnesses.length>targets.size||p.complete&&m.witnesses.length!==targets.size)fail('joint membership layout');
    const proved=new Set();m.witnesses.forEach((w,i)=>{if(key(w.target_id)!==key(m.target_ids[i]))fail('joint witness order');array(w.terms,'joint membership terms');equations(w.guards,'joint membership guards');string(w.status,'joint membership status');if(w.status==='proved'){if(!w.terms.length)fail('joint empty witness');proved.add(key(w.target_id));w.terms.forEach(q=>{if(!seeds.has(key(q.seed_id)))fail('joint witness seed');array(q.axes,'joint prolongation');equation(q.coefficient,'joint multiplier')})}else if(w.terms.length||w.guards.length)fail('joint unproved witness')});
    if(key(m.retained_ids)!==key(p.results.filter(r=>(!r.strong_zero||r.unsupported!==null)&&!proved.has(key(r.source_id))).map(r=>r.source_id)))fail('joint retained coverage')
   }
  }
  if(value.graded_joint_residual_chart){
   const c=value.graded_joint_residual_chart,p=value.graded_joint_graph_continuation,key=x=>JSON.stringify(x);object(c,'implicit residual chart');string(c.scope,'implicit residual scope');
   if(!p||!p.complete||c.upstream_sha256!==p.transport_sha256||!/^[a-f0-9]{64}$/.test(c.source_sha256))fail('implicit residual source');
   const expected=p.membership?p.membership.retained_ids:p.results.filter(r=>!r.strong_zero).map(r=>r.source_id);
   if(key(c.source_ids)!==key(expected)||p.results.some(r=>r.unsupported!==null))fail('implicit residual coverage');
   equations(c.targets,'implicit residual targets');equations(c.guards,'implicit residual guards');array(c.blocks,'implicit residual blocks');array(c.independent_by_parity,'implicit residual parity counts');
   const n=c.source_ids.length;if(c.constraint_body_witness!==undefined&&typeof c.constraint_body_witness!=='boolean')fail('implicit residual witness scope');if(c.targets.length!==n||c.independent_by_parity.length!==2||c.independent_by_parity.some(v=>!Number.isInteger(v)||v<0)||c.independent_by_parity.reduce((a,b)=>a+b,0)!==n)fail('implicit residual dimensions');
   const r=new Set(),q=new Set();for(const b of c.blocks){array(b.row_indices,'implicit block rows');array(b.column_indices,'implicit block columns');equations(b.guards,'implicit block guards');equations(b.witness_determinants,'implicit determinant witnesses');
    if(!b.row_indices.length||b.row_indices.length!==b.column_indices.length||b.witness_determinants.length!==2)fail('implicit block dimensions');
    for(const [ids,set] of [[b.row_indices,r],[b.column_indices,q]])for(const i of ids){if(!Number.isInteger(i)||i<0||i>=n||set.has(i))fail('implicit block partition');set.add(i)}
   }if(r.size!==n||q.size!==n)fail('implicit block coverage');
  }
  if(value.graded_joint_weighted_symbol){
   const w=value.graded_joint_weighted_symbol,p=value.graded_joint_graph_continuation,key=x=>JSON.stringify(x);object(w,'weighted residual symbol');string(w.scope,'weighted scope');
   if(!p||!p.complete||w.upstream_sha256!==p.transport_sha256||![w.source_sha256,w.witness_sha256].every(x=>/^[a-f0-9]{64}$/.test(x)))fail('weighted residual provenance');
   const expected=p.membership?p.membership.retained_ids:p.results.filter(r=>!r.strong_zero).map(r=>r.source_id);
   if(key(w.source_ids)!==key(expected)||p.results.some(r=>r.unsupported!==null))fail('weighted residual coverage');
   equations(w.fields,'weighted fields');equations(w.guards,'weighted guards');equations(w.guard_values,'weighted guard values');equations(w.covector,'weighted covector');array(w.body_point,'weighted body point');
   if(w.guards.length!==w.guard_values.length||w.guard_values.some(g=>g.text==='0')||!w.covector.length||w.covector.every(v=>v.text==='0'))fail('weighted exact point shape');
   for(const [a,n] of [[w.row_weights,w.source_ids.length],[w.column_weights,w.fields.length]]){array(a,'weights');if(a.length!==n||a.some(v=>!Number.isInteger(v)))fail('weighted dimensions')}
   for(const r of [w.ranks_plus,w.ranks_minus]){array(r,'weighted rank');if(r.length!==2||r.some(v=>!Number.isInteger(v)||v<0)||r[0]+r[1]!==w.source_ids.length)fail('weighted rank coverage')}
   if(key(w.ranks_plus)!==key(w.ranks_minus))fail('weighted parity ranks differ');for(const q of w.body_point){equation(q.variable,'weighted point variable');equation(q.value,'weighted point value')}
  }
  if(value.graded_affine_tail){
   const p=value.graded_affine_tail,t=value.graded_affine_transport,a=value.graded_affine_solutions,i=value.graded_affine_incidence,key=x=>JSON.stringify(x);
   object(p,'affine tail projection');string(p.scope,'affine tail scope');
   if(!a||!a.complete||!i||p.upstream_sha256!==(t?t.source_sha256:a.solution_sha256)||!/^[a-f0-9]{64}$/.test(p.certificate_sha256)||!/^[a-f0-9]{64}$/.test(p.source_sha256))fail('affine tail source binding');
   const expected=t?t.source_ids:[...value.graded_jet_graph.rules.map(r=>['prior_jet',r.source_id]),...value.graded_residual_membership.retained_ids.map(id=>['retained',id])];
   for(const name of ['source_ids','protected_ids','failed_ids','block_indices','records'])array(p[name],name);
   const source=new Set(expected.map(key)),protectedIds=new Set(p.protected_ids.map(key)),failed=new Set(p.failed_ids.map(key));
   if(key(expected)!==key(p.source_ids)||protectedIds.size!==p.protected_ids.length||p.protected_ids.some(k=>!source.has(key(k)))||key(p.failed_ids)!==key((t?.results||[]).filter(r=>r.unsupported!==null).map(r=>r.source_id))||new Set(p.block_indices).size!==p.block_indices.length||p.block_indices.some(k=>!a.block_indices.includes(k)))fail('affine tail row layout');
   if(p.records.length>p.block_indices.length||p.complete!==(p.records.length===p.block_indices.length))fail('affine tail progress');
   let changed=false;
   p.records.forEach((b,j)=>{
    object(b,'tail block');if(b.block_index!==p.block_indices[j])fail('tail block order');for(const name of ['target_ids','seed_ids','results'])array(b[name],name);equations(b.affine_targets,'tail affine targets');
    if(new Set(b.target_ids.map(key)).size!==b.target_ids.length||b.target_ids.some(k=>!source.has(key(k))||protectedIds.has(key(k))||failed.has(key(k))))fail('tail target row provenance');
    if(b.obstruction!==null){string(b.obstruction,'tail obstruction');if(b.results.length||b.seed_ids.length||b.affine_targets.length)fail('unproved projection changed row');return}
    if(!b.seed_ids.length||b.seed_ids.some(k=>!protectedIds.has(key(k))||failed.has(key(k)))||b.results.length!==b.target_ids.length)fail('tail seed row coverage');
    b.results.forEach((r,j)=>{if(key(r.source_id)!==key(b.target_ids[j]))fail('tail result row order');equation(r.replacement,'replacement');equations(r.multipliers,'left multipliers');equations(r.guards,'projection guards');string(r.status,'projection status');if(r.status==='target_free'){if(r.multipliers.length!==b.seed_ids.length)fail('tail multiplier coverage');changed=true}else if(r.multipliers.length||r.guards.length)fail('unproved projection multipliers')})
   });
   if(changed!==p.changed)fail('affine tail change accounting');
  }
  if(value.graded_affine_tail_tangency){
   const p=value.graded_affine_tail_tangency,t=value.graded_affine_tail,g=value.graded_graph_replay,key=x=>JSON.stringify(x);object(p,'affine tail tangency');string(p.scope,'selected tangency scope');
   if(!t||!t.complete||!g||p.upstream_sha256!==t.certificate_sha256||!/^[a-f0-9]{64}$/.test(p.source_sha256))fail('selected tangency source binding');
   for(const name of ['target_indices','null_columns','velocity_counts_by_parity','blocks'])array(p[name],name);
   if(p.velocity_counts_by_parity.length!==2||p.velocity_counts_by_parity.some(n=>!Number.isInteger(n)||n<0)||p.velocity_counts_by_parity.reduce((a,b)=>a+b,0)!==p.target_indices.length||p.null_columns.length!==p.target_indices.length||new Set(p.target_indices).size!==p.target_indices.length||new Set(p.null_columns).size!==p.null_columns.length||p.target_indices.some(n=>!Number.isInteger(n)||n<0||n>=primary.length)||p.null_columns.some(n=>!Number.isInteger(n)||n<0||n>=g.secondary_source_rows))fail('selected free null velocity coverage');
   const sources=new Set(t.source_ids.map(key)),pivots=new Set(),earlier=new Set();let targets=0;
   for(const b of p.blocks){array(b.source_ids,'tangent source ids');array(b.pivot_ids,'tangent pivot ids');equations(b.targets,'tangent targets');equations(b.earlier_dependencies,'earlier tangent dependencies');equation(b.guard,'tangent determinant');const own=new Set(b.source_ids.map(key));if(b.source_ids.some(id=>!sources.has(key(id)))||b.pivot_ids.length!==b.targets.length||b.earlier_dependencies.some(q=>!earlier.has(q.text)))fail('selected tangent block provenance');for(const id of b.pivot_ids){const k=key(id);if(!own.has(k)||pivots.has(k))fail('selected tangent pivot provenance');pivots.add(k)}for(const q of b.targets){if(earlier.has(q.text))fail('selected tangent target overlap');earlier.add(q.text)}targets+=b.targets.length}
   if(targets!==p.target_indices.length)fail('selected tangent block dimensions');
  }
  if(value.graded_factored_transport){
   const f=value.graded_factored_transport,t=value.graded_affine_transport,a=value.graded_affine_solutions, key=x=>JSON.stringify(x);
   object(f,'factored odd transport');string(f.scope,'factored scope');
   if(!a||value.status!=='partial'||f.upstream_sha256!==(value.graded_affine_tail?.changed?value.graded_affine_tail.certificate_sha256:(t?t.source_sha256:a.solution_sha256))||!/^[a-f0-9]{64}$/.test(f.source_sha256))fail('factored source binding');
   const expected=t?t.source_ids:[...value.graded_jet_graph.rules.map(r=>['prior_jet',r.source_id]),...value.graded_residual_membership.retained_ids.map(id=>['retained',id])];
   array(f.source_ids,'factored source ids');if(f.source_ids.length!==expected.length||f.source_ids.some((id,i)=>key(id)!==key(expected[i])))fail('factored source coverage');
   equations(f.guards,'factored guards');equations(f.denominators,'factored denominators');if(!f.denominators.length)fail('missing factored determinants');
   array(f.blocks,'factored blocks');const sources=new Set(f.source_ids.map(key)),pivots=new Set();
   for(const b of f.blocks){
    object(b,'factored block');array(b.source_ids,'block source ids');array(b.pivot_ids,'block pivot ids');equations(b.targets,'factored targets');
    if(!b.targets.length||b.targets.length>3||b.pivot_ids.length!==b.targets.length||b.source_ids.some(id=>!sources.has(key(id))))fail('factored block coverage');
    const ids=new Set(b.source_ids.map(key));for(const id of b.pivot_ids){const k=key(id);if(!ids.has(k)||pivots.has(k))fail('factored pivot provenance');pivots.add(k)}
   }
   array(f.results,'factored results');if(f.results.length>expected.length||f.complete!==(f.results.length===expected.length))fail('factored progress');
   f.results.forEach((r,i)=>{
    object(r,'factored result');if(key(r.source_id)!==key(expected[i])||!['source_zero','pivot_identity','structural_zero','retained'].includes(r.status))fail('factored result coverage');
    array(r.denominator_powers,'factored powers');if(r.denominator_powers.length!==f.denominators.length||r.denominator_powers.some(n=>!Number.isInteger(n)||n<0))fail('factored denominator powers');
    array(r.numerator,'factored numerator');if((r.status==='retained')!==Boolean(r.numerator.length)||(r.status==='pivot_identity'&&!pivots.has(key(r.source_id))))fail('factored residual status');
    r.numerator.forEach(v=>{object(v,'factored coefficient');equation(v.coefficient,'coefficient');equations(v.odd_monomial,'odd generators')});
   });
  }
  if(value.graded_factored_residual){
   const p=value.graded_factored_residual,f=value.graded_factored_transport,t=value.graded_affine_transport,key=x=>JSON.stringify(x);
   object(p,'factored residual analysis');string(p.scope,'factored residual scope');
   if(!f||!f.complete||p.upstream_sha256!==f.source_sha256||!/^[a-f0-9]{64}$/.test(p.transport_sha256)||!/^[a-f0-9]{64}$/.test(p.certificate_sha256))fail('factored residual source binding');
   const failed=new Set((t?.results||[]).filter(r=>r.unsupported!==null).map(r=>key(r.source_id)));
   const expected=f.results.filter(r=>r.status==='retained'||failed.has(key(r.source_id))).map(r=>r.source_id);
   for(const name of ['source_ids','upstream_failed_ids','membership_order','discharged_ids','retained_ids'])array(p[name],name);
   if(key(p.source_ids)!==key(expected)||key(p.upstream_failed_ids)!==key(expected.filter(id=>failed.has(key(id)))))fail('factored residual source coverage');
   array(p.expansions,'numerator expansions');if(p.expansions.length>expected.length)fail('expansion row bound');
   const expanded=new Set(),discharged=new Set();
   p.expansions.forEach((r,i)=>{
    const k=key(r.source_id);object(r,'numerator expansion');
    if(k!==key(expected[i])||!['upstream_unsupported','expansion_bound','expansion_unsupported','expanded','expanded_zero'].includes(r.status)||failed.has(k)!==(r.status==='upstream_unsupported'))fail('numerator source/status');
    if(['expanded','expanded_zero'].includes(r.status)){equation(r.polynomial,'expanded numerator');if((r.polynomial.text==='0')!==(r.status==='expanded_zero'))fail('expanded zero status');if(r.status==='expanded_zero')discharged.add(k);else expanded.add(k)}else if(r.polynomial!==null)fail('unproved numerator changed');
   });
   const finished=p.expansions.length===expected.length;
   if(!finished&&p.membership_order.length||finished&&(p.membership_order.length!==expanded.size||new Set(p.membership_order.map(key)).size!==expanded.size||p.membership_order.some(id=>!expanded.has(key(id)))))fail('factored membership partition');
   array(p.proofs,'factored membership proofs');if(p.proofs.length>p.membership_order.length||p.complete!==(finished&&p.proofs.length===p.membership_order.length))fail('factored residual progress');
   const retained=new Set();
   p.proofs.forEach((r,i)=>{
    const k=key(r.source_id);object(r,'factored membership proof');if(k!==key(p.membership_order[i]))fail('factored membership row order');
    array(r.seed_ids,'factored membership seeds');array(r.terms,'factored membership terms');equations(r.guards,'factored membership guards');string(r.status,'factored membership status');
    const seeds=new Set(r.seed_ids.map(key));if(seeds.size!==r.seed_ids.length||r.seed_ids.some(id=>!retained.has(key(id))))fail('factored membership cyclic seed');
    if(r.status==='proved'){if(!r.terms.length)fail('missing nonzero membership identity');discharged.add(k);for(const q of r.terms){if(!seeds.has(key(q.seed_id)))fail('unknown factored membership seed');array(q.axes,'derivatives');equation(q.coefficient,'left differential multiplier')}}
    else{if(r.terms.length||r.guards.length)fail('unproved factored membership');retained.add(k)}
   });
   if(key(p.discharged_ids)!==key(expected.filter(id=>discharged.has(key(id))))||key(p.retained_ids)!==key(expected.filter(id=>!discharged.has(key(id)))))fail('factored residual retained partition');
  }
  if(value.graded_exterior_membership){
   const p=value.graded_exterior_membership,t=value.graded_affine_transport,key=x=>JSON.stringify(x);
   object(p,'full exterior membership');if(!t||t.results.length!==t.source_ids.length||p.upstream_sha256!==t.source_sha256||!/^[a-f0-9]{64}$/.test(p.source_sha256))fail('exterior membership source binding');
   const nonzero=new Set(t.results.filter(r=>!r.strong_zero).map(r=>key(r.source_id)));
   for(const name of ['seed_ids','target_ids','retained_ids']){array(p[name],name);if(new Set(p[name].map(key)).size!==p[name].length||p[name].some(k=>!nonzero.has(key(k))))fail('exterior membership coverage')}
   const seed=new Set(p.seed_ids.map(key));if(p.target_ids.some(k=>seed.has(key(k))))fail('exterior source/target overlap');
   array(p.witnesses,'exterior witnesses');if(p.witnesses.length>p.target_ids.length)fail('exterior witness coverage');
   const proved=new Set();
   for(const [i,w] of p.witnesses.entries()){
    if(key(w.target_id)!==key(p.target_ids[i]))fail('exterior witness source order');
    array(w.terms,'left exterior terms');equations(w.guards,'exterior guards');string(w.status,'exterior membership status');
    if(w.status==='proved'){
     proved.add(key(w.target_id));for(const q of w.terms){if(!seed.has(key(q.seed_id)))fail('nonseed exterior relation');array(q.axes,'derivatives');equation(q.coefficient,'left Grassmann multiplier')}
    }else if(w.terms.length||w.guards.length)fail('unproved exterior relation');
   }
   if(p.retained_ids.length!==nonzero.size-proved.size||p.retained_ids.some(k=>proved.has(key(k))))fail('exterior retained source partition');
  }


 }
 if(value.lineage)graph(value.lineage,'lineage');
 if(value.steps){array(value.steps,'steps',100);value.steps.forEach(s=>{object(s,'step');['id','title','note','status'].forEach(k=>string(s[k],'step '+k));equations(s.equations,'step equations')})}
 if(value.consistency_steps){array(value.consistency_steps,'consistency steps');value.consistency_steps.forEach(s=>{object(s,'consistency');string(s.constraint,'consistency constraint');string(s.outcome,'consistency outcome');equation(s.raw,'raw bracket');equation(s.reduced,'reduced bracket');if(s.closure_witness)equation(s.closure_witness,'weak closure witness')})}
 if(value.brackets)matrix(value.brackets);
 if(value.bracket_blocks){array(value.bracket_blocks,'bracket blocks',10);value.bracket_blocks.forEach(matrix)}
 if(value.count_scope!==undefined)string(value.count_scope,'count scope');
 if(value.tensor_view){const t=value.tensor_view;object(t,'tensor view');['constraints','momenta','primaries','secondaries'].forEach(k=>equations(t[k],'tensor '+k));['action','curvatures','variation','hamiltonians'].forEach(k=>{if(t[k])equations(t[k],'tensor '+k)});t.constraints.forEach(c=>{if(!Number.isInteger(c.generation)||c.generation<1)fail('tensor generation');string(c.origin,'tensor origin')});graph(t.lineage,'tensor lineage')}
 if(value.tensor_view){const ids=[];for(const c of value.tensor_view.constraints){if(c.component_ids){array(c.component_ids,'component references');for(const ref of c.component_ids){if(typeof ref!=='string'||!/^c[1-9]\d*$/.test(ref)||Number(ref.slice(1))>value.constraints.length)fail('component reference');if(value.constraints[Number(ref.slice(1))-1].generation!==c.generation)fail('tensor component generation');ids.push(ref)}}}if((ids.length||value.tensor_view.report_pages===false)&&(ids.length!==value.constraints.length||new Set(ids).size!==ids.length))fail('tensor component coverage')}
 if(value.tensor_metadata){
  const metadata=value.tensor_metadata;object(metadata,'tensor metadata');
  if(!Number.isInteger(metadata.spacetime_dimension)||metadata.spacetime_dimension<1)fail('tensor spacetime dimension');
  string(metadata.status,'tensor metadata status');array(metadata.diagnostics,'tensor diagnostics');metadata.diagnostics.forEach(v=>string(v,'tensor diagnostic'));
  array(metadata.index_spaces,'index spaces',1000);const spaces=new Map();
  for(const space of metadata.index_spaces){
   object(space,'index space');string(space.name,'index space name');if(spaces.has(space.name))fail('duplicate index space');
   if(!(Number.isInteger(space.dimension)&&space.dimension>=0)&&!(typeof space.dimension==='string'&&space.dimension.length>0&&space.dimension.length<=100))fail('index space dimension');
   if(!Number.isInteger(space.first)||space.first<0)fail('index space first');
   if(Number.isInteger(space.dimension)){if(space.last!==space.first+space.dimension-1)fail('index space range')}else string(space.last,'symbolic index last');
   array(space.symbols,'index symbols',100);if(!space.symbols.length)fail('index symbols');space.symbols.forEach(v=>string(v,'index symbol'));spaces.set(space.name,space);
  }
  array(metadata.tensors,'tensor declarations');const fields=new Set(),names=new Set();
  for(const tensor of metadata.tensors){
   object(tensor,'tensor declaration');string(tensor.name,'tensor name');if(names.has(tensor.name))fail('duplicate tensor name');names.add(tensor.name);
   if(!Number.isInteger(tensor.degree)||tensor.degree<0||tensor.degree>metadata.spacetime_dimension)fail('tensor degree');
   const slots=key=>{array(tensor[key],'tensor '+key,1000);for(const slot of tensor[key]){object(slot,'tensor slot');if(!spaces.has(slot.space)||!['lower','upper'].includes(slot.variance))fail('tensor index slot')}};
   slots('slots');slots('momentum_slots');if(tensor.momentum_slots.length!==tensor.slots.length)fail('tensor momentum slots');
   tensor.slots.forEach((slot,i)=>{const dual=tensor.momentum_slots[i];if(dual.space!==slot.space||dual.variance===slot.variance)fail('tensor momentum variance')});
   array(tensor.antisymmetry,'tensor antisymmetry',100);for(const group of tensor.antisymmetry){array(group,'antisymmetry slots',1000);if(group.length<2||new Set(group).size!==group.length||group.some(i=>!Number.isInteger(i)||i<0||i>=tensor.slots.length))fail('tensor antisymmetry slots')}
   array(tensor.components,'tensor components');for(const component of tensor.components){object(component,'tensor component');string(component.field,'tensor component field');string(component.momentum,'tensor component momentum');if(fields.has(component.field))fail('duplicate tensor component field');fields.add(component.field);array(component.indices,'tensor component indices',1000);if(component.indices.length!==tensor.slots.length)fail('tensor component slot count');component.indices.forEach((index,i)=>{const space=spaces.get(tensor.slots[i].space);if(!Number.isInteger(index)||index<space.first||(Number.isInteger(space.dimension)&&index>space.last))fail('tensor component index range')});for(const group of tensor.antisymmetry){const indices=group.map(i=>component.indices[i]);if(indices.some((index,i)=>i>0&&index<=indices[i-1]))fail('tensor component antisymmetry order')};if(component.momentum!=='pi_'+component.field)fail('tensor component momentum provenance')}
  }
 }
 if(value.summary_metrics){array(value.summary_metrics,'summary metrics',10);value.summary_metrics.forEach(m=>{object(m,'summary metric');['key','label','level'].forEach(k=>string(m[k],'metric '+k));if(m.value!==null&&typeof m.value!=='number'&&typeof m.value!=='string')fail('summary metric value')})}
 if(value.certification){object(value.certification,'certification');string(value.certification.level,'certification level');string(value.certification.scope,'certification scope')}
 if(value.dirac_trace){array(value.dirac_trace,'Dirac trace',100);value.dirac_trace.forEach(round=>{object(round,'Dirac round');if(!Number.isInteger(round.round)||round.round<1||!Number.isInteger(round.next_generation)||round.next_generation<2)fail('Dirac round number');['equations','source_densities','particular_multipliers','weak_remainders','added_constraints','redundant_conditions','pending_conditions','regularity'].forEach(k=>equations(round[k],'Dirac '+k));['constraint_rows','multiplier_columns','free_multiplier_columns'].forEach(k=>{array(round[k],'Dirac '+k);if(round[k].some(i=>!Number.isInteger(i)||i<0))fail('Dirac row index')})})}
 if(value.derivation_contract_version!==undefined){
  if(value.derivation_contract_version!==1)fail('derivation contract version');
  const required=['action','split','curvatures','variation','momenta','legendre','hamiltonian','consistency','bianchi','brackets','classification','reducibility','dof','audit'];
  if(value.steps.length!==required.length||value.steps.some((step,i)=>step.id!==required[i]))fail('common derivation section order');
  object(value.termination,'termination');string(value.termination.status,'termination status');if(typeof value.termination.closed_on_chart!=='boolean'||typeof value.termination.unresolved_multiplier_system!=='boolean')fail('termination flags');
  if(value.termination.obstruction!==null)string(value.termination.obstruction,'termination obstruction');
  if(value.termination.closed_on_chart&&value.termination.unresolved_multiplier_system)fail('contradictory termination');
  if(value.termination.pending_constraints)equations(value.termination.pending_constraints,'pending terminal constraints');
  if(value.termination.multiplier_branches){array(value.termination.multiplier_branches,'mechanical branches',100);value.termination.multiplier_branches.forEach(branch=>{object(branch,'mechanical branch');if(typeof branch.preserved!=='boolean')fail('mechanical preservation flag');['assignments','residuals','regularity'].forEach(key=>equations(branch[key],'mechanical '+key))})}
  if(value.phase_space_transitions){array(value.phase_space_transitions,'phase transitions',20);value.phase_space_transitions.forEach(transition=>{object(transition,'phase transition');['source','target','status','scope'].forEach(key=>string(transition[key],'transition '+key));equations(transition.equations,'transition equations');if(transition.hamiltonian_equations)equations(transition.hamiltonian_equations,'transition Hamiltonians')})}
  array(value.symbol_definitions,'symbol definitions',100);value.symbol_definitions.forEach(item=>{object(item,'symbol definition');string(item.symbol,'symbol');string(item.meaning,'symbol meaning')});
  object(value.field_declarations,'field declarations');if(JSON.stringify(value.field_declarations.tensors)!==JSON.stringify(value.tensor_metadata.tensors))fail('field declaration metadata mismatch');array(value.field_declarations.tensors,'declared tensors');array(value.field_declarations.canonical_components,'canonical components');string(value.field_declarations.scope,'declaration scope');value.field_declarations.canonical_components.forEach(component=>{object(component,'canonical component');['coordinate','velocity','momentum'].forEach(key=>equation(component[key],'canonical '+key))});
  array(value.generation_evidence,'generation evidence',100);const refs=new Set();value.generation_evidence.forEach(group=>{object(group,'generation group');if(!Number.isInteger(group.generation)||group.generation<1||group.generation>100)fail('evidence generation');array(group.evidence,'generation witnesses');if(group.stored_rows!==group.evidence.length)fail('generation witness count');group.evidence.forEach(row=>{object(row,'generation witness');if(!/^c[1-9]\d*$/.test(row.constraint)||Number(row.constraint.slice(1))>value.constraints.length||refs.has(row.constraint))fail('generation witness reference');refs.add(row.constraint);if(value.constraints[Number(row.constraint.slice(1))-1].generation!==row.generation||row.generation!==group.generation)fail('generation witness mismatch');string(row.status,'generation witness status');string(row.origin,'generation witness origin');array(row.rounds,'witness rounds');if(row.rounds.some(i=>!Number.isInteger(i)||i<1||i>value.dirac_trace.length))fail('generation witness round');array(row.sources,'witness sources');row.sources.forEach(source=>{if(!/^c[1-9]\d*$/.test(source)||Number(source.slice(1))>value.constraints.length)fail('generation witness source')})})});if(refs.size!==value.constraints.length)fail('generation witness coverage');
  const metrics=new Map();value.summary_metrics.forEach(metric=>{if(metrics.has(metric.key))fail('duplicate summary metric');metrics.set(metric.key,metric)});
  for(const key of ['first_class','second_class','degrees_of_freedom'])if(!metrics.has(key)||metrics.get(key).value!==value.counts[key])fail('summary metric disagrees with count');
  for(const round of value.dirac_trace){if(!Number.isInteger(round.constraint_count)||round.constraint_count<0||round.constraint_rows.some(i=>i>=round.constraint_count)||new Set(round.constraint_rows).size!==round.constraint_rows.length)fail('round constraint coverage');if(round.covers_full_system!==(round.constraint_rows.length===round.constraint_count))fail('round full coverage flag');if(round.source_densities.length!==round.constraint_rows.length||round.equations.length!==round.constraint_rows.length)fail('round equation count');if(!Number.isInteger(round.differential_order)||round.differential_order<0)fail('round jet order');string(round.proof_level,'round proof level');string(round.solution_status,'multiplier solution status');string(round.solution_scope,'multiplier solution scope');['free_functions','multiplier_solution_equations','pending_multiplier_sources'].forEach(key=>equations(round[key],'round '+key));['pivot_constraint_rows','pivot_multiplier_columns','compatibility_rows','pending_multiplier_rows'].forEach(key=>{array(round[key],'round '+key);if(round[key].some(i=>!Number.isInteger(i)||i<0))fail('round pivot/compatibility index')});for(const key of ['multiplier_operators','free_multiplier_basis','pending_multiplier_operators']){if(round[key])matrix(round[key])}const operators=round.multiplier_operators;if(operators&&(operators.rows!==round.constraint_rows.length||operators.columns!==round.multiplier_columns.length))fail('multiplier operator coverage')}
 }
 if(value.export){object(value.export,'export');['tex_filename','model','scope','content_sha256'].forEach(k=>string(value.export[k],'export '+k));if(!/^[a-z0-9-]{1,125}\.tex$/.test(value.export.tex_filename))fail('export filename');if(!/^[a-f0-9]{64}$/.test(value.export.content_sha256))fail('export content hash');if(value.export.model!==value.title)fail('export model differs from displayed model')}
 if(value.provenance){object(value.provenance,'provenance');if(typeof value.provenance.application_revision!=='string'||! /^[a-f0-9]{64}$/.test(value.provenance.application_revision))fail('application revision')}
 if(value.pdf){object(value.pdf,'pdf');string(value.pdf.status,'pdf status');if(value.pdf.status==='ready'){string(value.pdf.data_base64,'pdf bytes');if(value.pdf.data_base64.length>28000000||!/^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(value.pdf.data_base64))fail('invalid PDF payload')}}
 return value;
}
function groupConstraintGenerations(constraints){const groups=new Map();for(const constraint of constraints){if(!groups.has(constraint.generation))groups.set(constraint.generation,[]);groups.get(constraint.generation).push(constraint)}return Array.from(groups,([generation,items])=>({generation,items})).sort((a,b)=>a.generation-b.generation)}
// Older v1 graded snapshots already recorded the exact half-dimension but
// did not render it. Show both quantities without modifying the saved proof.
function gradedDisplayMetrics(result){
 if(result.mode!=='graded_affine')return result.summary_metrics;
 const c=result.counts,level=result.status==='generic_sector'?'certified':'unresolved';
 const fields=[['even_dirac_dof','Even DoF (Dirac convention: half of phase dimension)'],
  ['reduced_phase_dimension_even','Even physical phase dimension'],
  ['reduced_phase_dimension_odd','Odd physical Grassmann phase dimension'],
  ['odd_dirac_dof','Odd DoF (Dirac convention: half of phase dimension)'],
  ['first_class_even','Even first class'],['first_class_odd','Odd first class'],
  ['second_class_even','Even second class'],['second_class_odd','Odd second class']];
 return fields.map(([key,label])=>({key,label,value:key==='odd_dirac_dof'?(c.odd_dirac_dof??c.odd_canonical_pair_equivalents??null):key==='even_dirac_dof'?(c.even_dirac_dof??(c.bosonic_canonical_pairs===null||c.bosonic_canonical_pairs===undefined?null:String(c.bosonic_canonical_pairs))):(c[key]??null),level}));
}
if(typeof module!=='undefined'&&module.exports)module.exports={validateSavedResult,groupConstraintGenerations,gradedDisplayMetrics};

function uniformDerivation(result){
 const titles=[['action','Starting action'],['split','Time and spatial decomposition'],['curvatures','Definitions and index conventions'],['variation','First variation'],['momenta','Derivation of canonical momenta'],['legendre','Primary constraints'],['hamiltonian','Canonical and total Hamiltonian'],['consistency','Consistency and later constraint generations'],['bianchi','Bianchi and Noether identities'],['brackets','Poisson brackets'],['classification','First- and second-class classification'],['reducibility','Relations between constraints and regularity'],['dof','Independent counting and physical degrees of freedom'],['audit','Recorded consistency rounds and termination']];
 const steps=result.steps||[];
 if(result.derivation_contract_version===1)return steps.map((stage,i)=>{const step={...stage,title:(i+1)+'. '+stage.title};if(stage.id==='consistency'){step.groups=groupConstraintGenerations(result.constraints).filter(g=>g.generation>1);if(!result.action_run)step.equations=[]}return step});
 return titles.map(([id,title],i)=>{const saved=steps.find(s=>s.id===id);const step=saved?{...saved,title:(i+1)+'. '+title}:{id,title:(i+1)+'. '+title,status:'not_recorded',note:'This backend has not recorded this step. No missing derivation is inferred.',equations:[]};if(id==='brackets'&&!saved){const matrices=[result.brackets,...(result.bracket_blocks||[])].filter(Boolean);step.status=matrices.length?'computed':'not_recorded';step.note=matrices.length?'Computed Poisson blocks, in the canonical phase spaces and scope stated below.':''+step.note}if(id==='audit'&&(result.dirac_trace||[]).length){step.status='recorded_certificate';step.note='Computed consistency rounds and exact termination state; no missing round is inferred.'}if(id==='split'&&result.mode==='mechanical'){step.status='not_applicable';step.note='Finite-dimensional system: no spatial split is defined.'}if(id==='consistency'){step.groups=groupConstraintGenerations(result.constraints).filter(g=>g.generation>1);if(!result.action_run)step.equations=[]}return step});
}
if(typeof module!=='undefined'&&module.exports)module.exports.uniformDerivation=uniformDerivation;

