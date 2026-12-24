'use strict';

// Compile a scalar density to ordered products. Keep factor order even for odd fields.
function compileCovariant(source, config, graded=false) {
  function fail(message) { throw new Error('Einstein input: '+message); }
  const check=(condition,message)=>{if (!condition) fail(message);};
  function keys(obj, names) {
    check(obj && typeof obj==='object' && !Array.isArray(obj),'Expected a declaration object.');
    for (const k of Object.keys(obj)) check(names.includes(k),'Unknown declaration '+k);
  }
  keys(config,['name','spatial','metric','internal','fields','parameters','curls']);
  const {spatial,fields,parameters=[],internal={},curls={}}=config;
  const id=s=>typeof s==='string' && /^[A-Za-z][A-Za-z0-9]*$/.test(s);
  check(Array.isArray(spatial)&&spatial.length>=1&&spatial.length<=5&&spatial.every(id),'Declare 1–5 spatial coordinates.');
  check(Array.isArray(parameters)&&parameters.every(id),'Invalid parameters.');
  check(internal && typeof internal==='object'&&!Array.isArray(internal)&&
    curls && typeof curls==='object'&&!Array.isArray(curls),'Internal spaces and curls must be objects.');
  const dim=spatial.length+1;
  const spaces=new Map();
  function addSpace(labels, metric) {
    check(Array.isArray(metric)&&metric.length>0&&metric.length<=8&&metric.every(x=>x===1||x===-1),'Expected diagonal metric signs ±1.');
    for (const label of labels) {
      check(id(label)&&!spaces.has(label),'Invalid or duplicate index '+label);
      spaces.set(label,metric);
    }
    return metric;
  }
  const spacetime=addSpace('mu nu rho sigma alpha beta gamma delta lambda kappa tau xi omega chi phi psi theta eta zeta iota pi upsilon omicron epsilon'.split(' '),
    config.metric??[-1,...spatial.map(()=>1)]);
  check(spacetime.length===dim,'Spacetime metric dimension mismatch.');
  for (const [letters,metric] of Object.entries(internal)) {
    check(/^[A-Za-z]+$/.test(letters),'List internal indices as letters, e.g. abc.');
    addSpace([...letters],metric);
  }
  function space(label) {
    check(spaces.has(label),'Unknown index '+label);
    return spaces.get(label);
  }
  const spec={name:config.name||'Covariant action',spatial_coordinates:spatial,parameters,
    fields:[],velocities:[],tensor_fields:[],density:''};
  const parities=[], tensors=new Map(), reserved=['epsilon','varepsilon','eta','delta','partial'];
  check(fields && typeof fields==='object'&&!Array.isArray(fields)&&Object.keys(fields).length,'Declare tensor fields.');
  let budget=300000;
  function spend(n=1) {budget-=n;check(budget>=0,'Contraction too large. Reduce dimensions or split the expression.');}
  function enumerate(ranges,visit,tuple=[]) {
    spend();
    if (tuple.length===ranges.length) return visit(tuple);
    for(let i=0;i<ranges[tuple.length].length;i++) enumerate(ranges,visit,[...tuple,i]);
  }
  for(const [name,decl] of Object.entries(fields)) {
    check(id(name)&&!reserved.includes(name)&&!parameters.includes(name),'Invalid or reserved field '+name);
    const d=typeof decl==='number'?{form:decl}:decl;
    keys(d,['form','slots','antisymmetric','symmetric','parity']);
    const form=d.form!==undefined;
    if(form) check(Number.isInteger(d.form)&&d.form>=0&&d.form<=dim&&d.slots===undefined&&
      !d.antisymmetric&&!d.symmetric,'Invalid form degree or extra slots for '+name);
    const slots=form?Array(d.form).fill('-mu'):d.slots;
    check(Array.isArray(slots)&&slots.length<=8&&slots.every(x=>typeof x==='string'&&/^[+-][a-zA-Z]+$/.test(x)),'Expected signed slots for '+name);
    const ranges=slots.map(x=>space(x.slice(1)));
    const groups=[],used=new Set();
    function symmetry(list,odd) {
      check(Array.isArray(list),'Expected symmetry groups.');
      for(const group of list){
        check(Array.isArray(group)&&group.length>=2,'Invalid symmetry group.');
        for(const i of group) {
          check(Number.isInteger(i)&&i>=0&&i<slots.length&&!used.has(i)&&ranges[i]===ranges[group[0]]&&
            slots[i][0]===slots[group[0]][0],'Incompatible symmetry slots for '+name);
          used.add(i);
        }
        groups.push({group,odd});
      }
    }
    symmetry(form&&d.form>1?[slots.map((_,i)=>i)]:(d.antisymmetric??[]),true);
    symmetry(d.symmetric??[],false);
    const parity=d.parity??0;
    check(parity===0||(graded&&parity===1),'Choose graded field theory for odd fields.');
    const component=tuple=>name+tuple.join('');
    const components=[];
    enumerate(ranges,tuple=>{
      for(const {group,odd} of groups) for(let j=1;j<group.length;j++)
        if(tuple[group[j-1]]+(odd?1:0)>tuple[group[j]]) return;
      check(spec.fields.length<256,'More than 256 independent components.');
      const field=component(tuple);
      components.push({field,indices:tuple});
      spec.fields.push(field);
      spec.velocities.push('v'+field);
      parities.push(parity);
    });
    check(components.length,'No independent components for '+name);
    if(form) spec.tensor_fields.push({name,degree:d.form,components});
    tensors.set(name,{slots,ranges,groups,component});
  }
  if(graded) spec.parities=parities;
  if(graded||!spec.tensor_fields.length) delete spec.tensor_fields;
  const all=[...spatial,...parameters,...spec.fields,...spec.velocities];
  check(!all.some(x=>['D','pi','KroneckerDelta','LeviCivita'].includes(x)),'Reserved component or parameter name.');
  check(new Set(all).size===all.length,'Duplicate field, velocity, parameter or coordinate.');
  for(const p of parameters) check(!reserved.includes(p),'Reserved parameter '+p);
  for(const [name,a] of Object.entries(curls)){
    const t=tensors.get(a);
    check(id(name)&&!reserved.includes(name)&&!tensors.has(name)&&!parameters.includes(name)&&
      t?.slots.length===1&&t.ranges[0]===spacetime&&t.slots[0][0]==='-','Invalid Abelian curl '+name);
  }

  check(typeof source==='string'&&source.length<=12000,'Provide a single formula up to 12000 characters.');
  let text=source.replace(/%[^\n]*/g,'').trim();
  for(const [l,r] of [['$$','$$'],['$','$'],['\\[','\\]'],['\\(','\\)'],['\\begin{equation}','\\end{equation}']]){
    if(text.startsWith(l)&&text.endsWith(r)){text=text.slice(l.length,-r.length).trim();break;}
  }
  text=text.replace(/^(?:L|ℒ|\\mathcal\s*\{L\})\s*=\s*/,'');
  if(/^S\s*=/.test(text)){
    const action=text.match(/^S\s*=\s*\\int(?![A-Za-z])\s*(.*)$/s);
    check(action,'Expected S = \\int with a coordinate measure.');
    const body=action[1];
    const measure=/(?:\\mathrm\{d\}|d)\s*\^(?:\{(\d+)\}|(\d+))\s*x/g;
    const matches=[...body.matchAll(measure)];
    const m=matches[0];
    check(matches.length===1&&Number(m[1]||m[2])===dim&&
      (m.index===0||m.index+m[0].length===body.length),
      'Use d^'+dim+'x before or after the density.');
    text=body.slice(0,m.index)+body.slice(m.index+m[0].length);
  }
  text=text.replace(/(\\[dt]?frac)\s*(\d)(\d)(?!\d)/g,'$1{$2}{$3}');
  const tokens=(text.match(/\\[a-zA-Z]+|\\.|[A-Za-z][A-Za-z0-9]*|\d+|\S/g)||[])
    .filter(x=>!/^\\(?:left|right|quad|qquad|[,;:! ])$/.test(x));
  let pos=0,depth=0;
  const peek=()=>tokens[pos], take=()=>tokens[pos++];
  function expect(t){check(take()===t,'Expected '+t);}
  function label(t){return t?.replace(/^\\/,'');}
  function indices(){
    const out=[];
    while(peek()==='_'||peek()==='^'){
      if(peek()==='^'&&/^\d+$/.test(tokens[pos+(tokens[pos+1]==='{'?2:1)]))break;
      const up=take()==='^', grouped=peek()==='{';
      if(grouped) take();
      do{
        const raw=take();
        check(raw&&id(label(raw)),'Expected index.');
        const names=raw.startsWith('\\')||spaces.has(raw)?[label(raw)]:[...raw];
        for(const name of names) out.push({name,up,range:space(name)});
      }while(grouped&&peek()!=='}');
      if(grouped) expect('}');
    }
    return out;
  }
  function scalar(value){return [{sign:1,factors:[{value,indices:[]}]}];}
  function multiply(a,b){
    spend(a.length*b.length);
    check(a.length*b.length<=2048,'Too many distributed terms.');
    return a.flatMap(x=>b.map(y=>{
      spend(x.factors.length+y.factors.length);
      return {sign:x.sign*y.sign,factors:[...x.factors,...y.factors]};
    }));
  }
  function integer(){
    const braces=peek()==='{';
    if(braces) take();
    const n=take();
    check(/^\d{1,8}$/.test(n),'Expected an unsigned integer.');
    if(braces) expect('}');
    return Number(n);
  }
  function atom(){
    const t=take(), name=label(t);
    if(['(','{','['].includes(t)){
      const terms=sum();
      expect({'(':')','{':'}','[':']'}[t]);
      return terms;
    }
    if(['\\frac','\\dfrac','\\tfrac'].includes(t)){
      const a=integer(),b=integer();
      check(b>0,'Zero denominator.');
      return scalar('('+a+'/'+b+')');
    }
    if(/^\d+$/.test(t)){check(t.length<=8,'Integer too large.');return scalar(String(Number(t)));}
    if(parameters.includes(name))return scalar(name);
    check(id(name),'Expected a tensor or coefficient, found '+(t||'end of expression'));
    if(name==='partial'){
      const ix=indices();
      check(ix.length===1&&ix[0].range===spacetime,'A partial derivative needs one spacetime index.');
      const group=peek()==='{';
      if(group)take();
      const f=label(take()), slots=indices();
      if(group)expect('}');
      check(tensors.has(f),'Differentiate one declared field.');
      return [{sign:1,factors:[{name:f,indices:slots,derivative:ix[0]}]}];
    }
    const ix=indices();
    if(Object.hasOwn(curls,name)){
      check(ix.length===2&&ix.every(i=>i.range===spacetime),'Curl needs two spacetime indices.');
      return [0,1].map(j=>({sign:j?-1:1,factors:[{name:curls[name],indices:[ix[1-j]],derivative:ix[j]}]}));
    }
    return [{sign:1,factors:[{name,indices:ix}]}];
  }
  function sum(){
    check(++depth<=40,'Too many nested groups.');
    const terms=[];
    do {
      const sign=peek()==='-'||peek()==='+'?(take()==='-'?-1:1):1;
      let term=[{sign,factors:[]}];
      do{
        let factors=atom();
        if(peek()==='^'){
          take();
          const n=integer();
          check(n>=1&&n<=8&&factors.every(t=>t.factors.every(f=>!f.indices.length&&!f.derivative)),'Powers require scalars and exponents 1–8.');
          const base=factors;
          for(let i=1;i<n;i++) factors=multiply(factors,base);
        }
        term=multiply(term,factors);
        if(['*','\\cdot','\\times'].includes(peek()))take();
        else if(peek()==='/'){
          take();
          const n=integer();
          check(n>0,'Zero denominator.');
          term=multiply(term,scalar('(1/'+n+')'));
          if(['*','\\cdot','\\times'].includes(peek()))take();
          else if(!peek()||['+', '-',')','}',']'].includes(peek()))break;
        }
        else if(!peek()||['+', '-',')','}',']'].includes(peek()))break;
      }while(true);
      terms.push(...term);
    }while(peek()==='+'||peek()==='-');
    depth--;
    return terms;
  }

  function evaluate(f,values){
    if(f.value)return [1,f.value];
    const {name,indices,derivative}=f;
    const tuple=indices.map(i=>values.get(i.name));
    let sign=1;
    if(!tensors.has(name)){
      const r=indices[0].range;
      if(name==='eta'||name==='delta')
        return [tuple[0]===tuple[1]?(indices[0].up===indices[1].up?r[tuple[0]]:1):0,''];
      if(new Set(tuple).size!==tuple.length)return [0,''];
      for(let j=0;j<tuple.length;j++){
        if(!indices[j].up)sign*=r[tuple[j]];
        for(let k=0;k<j;k++)if(tuple[k]>tuple[j])sign*=-1;
      }
      return [sign,''];
    }
    const tensor=tensors.get(name);
    indices.forEach((i,j)=>{if(i.up!==(tensor.slots[j][0]==='+'))sign*=i.range[tuple[j]];});
    for(const {group,odd} of tensor.groups){
      for(let k=1;k<group.length;k++)for(let j=0;j<k;j++){
        const a=group[j],b=group[k];
        if(odd&&tuple[a]===tuple[b])return [0,''];
        if(tuple[a]>tuple[b]){
          [tuple[a],tuple[b]]=[tuple[b],tuple[a]];
          if(odd)sign*=-1;
        }
      }
    }
    let field=tensor.component(tuple);
    if(derivative){
      const axis=values.get(derivative.name);
      if(derivative.up)sign*=spacetime[axis];
      field=axis?'D('+field+','+spatial[axis-1]+')':'v'+field;
    }
    return [sign,field];
  }

  const terms=sum(), collected=new Map();
  check(!peek(),'Unexpected token '+peek());
  for(const {factors,sign} of terms){
    const pairs=new Map();
    for(const f of factors){
      const ix=f.indices;
      if(!f.value){
        const t=tensors.get(f.name);
        if(t)check(t.slots.length===ix.length&&ix.every((i,j)=>i.range===t.ranges[j]),'Wrong number or type of indices on '+f.name);
        else{
          check(reserved.includes(f.name)&&ix.length&&ix.every(i=>i.range===ix[0].range),'Unknown or incompatible tensor '+f.name);
          if(f.name==='eta'||f.name==='delta'){
            check(ix.length===2&&(f.name==='delta'?ix[0].up!==ix[1].up:ix[0].up===ix[1].up),'Use mixed delta or metric eta with equal variance.');
          }else check(ix.length===ix[0].range.length,'Epsilon rank must equal the index space dimension.');
        }
      }
      for(const i of f.derivative?[f.derivative,...ix]:ix){
        if(!pairs.has(i.name))pairs.set(i.name,[]);
        pairs.get(i.name).push(i);
      }
    }
    const labels=[...pairs.keys()];
    for(const [name,list] of pairs)
      check(list.length===2&&list[0].up!==list[1].up,'Index '+name+' must occur once up and once down in each term.');
    check(labels.length<=10,'Too many contracted indices.');
    enumerate(labels.map(space),tuple=>{
      const values=new Map(labels.map((label,j)=>[label,tuple[j]]));
      const product=[];
      let coefficient=sign;
      for(const f of factors){
        spend();
        const [s,value]=evaluate(f,values);
        if(!s)return;
        coefficient*=s;
        if(value)product.push(value);
      }
      const key=product.join('*')||'1';
      collected.set(key,(collected.get(key)||0)+coefficient);
    });
  }
  const pieces=[];
  for(const [key,n] of collected)if(n)pieces.push((n<0?'-':'+')+(Math.abs(n)===1?'':Math.abs(n)+'*')+key);
  check(pieces.length<=2048,'Expanded density too large.');
  spec.density=pieces.join('').replace(/^\+/,'')||'0';
  check(spec.density.length<=60000,'Expanded density too long.');
  return spec;
}
if(typeof module!=='undefined')module.exports={compileCovariant};

if(typeof document!=='undefined') document.addEventListener('DOMContentLoaded',()=>{
  const panel=$('covariant-panel'), formula=$('covariant-density'), declaration=$('covariant-config');
  function refresh(){
    $('covariant-mode').hidden=!['affine','graded_affine'].includes($('mode').value);
    panel.hidden=!covariantMode;
    $('component-tools').hidden=covariantMode;
    $('tex-convert').hidden=covariantMode;
    $('structured').hidden=covariantMode||jsonMode;
    $('json-editor').hidden=covariantMode||!jsonMode;
    for(const [id,selected] of [['form-mode',!jsonMode&&!covariantMode],['json-mode',jsonMode&&!covariantMode],['covariant-mode',covariantMode]])
      $(id).classList.toggle('selected',selected);
  }
  $('covariant-mode').onclick=()=>{
    clearCurrentResult();
    $('error').textContent='';
    covariantMode=true;
    refresh();
  };
  $('covariant-preview').onclick=()=>{
    $('error').textContent='';
    try { $('covariant-output').textContent=JSON.stringify(getSpec(),null,2); }
    catch(e){ $('covariant-output').textContent=''; $('error').textContent=e.message; }
  };
  for(const field of [formula,declaration])field.oninput=()=>{$('covariant-output').textContent='';};
  $('covariant-back').onclick=()=>{
    covariantMode=false;
    $('error').textContent='';
    refresh();
  };
  $('bf-four').onclick=()=>{
    declaration.value=JSON.stringify({name:'4D Abelian BF',spatial:['x','y','z'],fields:{A:1,B:2},curls:{F:'A'}},null,2);
    formula.value='\\mathcal{L}=\\frac{1}{4}\\epsilon^{\\mu\\nu\\rho\\sigma} B_{\\mu\\nu} F_{\\rho\\sigma}';
    formula.oninput();
    clearCurrentResult();
  };
  for(const id of ['form-mode','json-mode']){
    const fn=$(id).onclick;
    $(id).onclick=()=>{
      if(covariantMode){
        try { fillSpec(getSpec()); }
        catch(e){$('error').textContent=e.message;return;}
        covariantMode=false;
        $('error').textContent='';
      }
      fn();
      refresh();
    };
  }
  window.resetCovariant=()=>{
    covariantMode=false;
    $('covariant-output').textContent='';
    refresh();
  };
  refresh();
});
