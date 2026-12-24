// Parse a component formula only. No macro expansion or TeX execution.
function parseTexFormula(source, spec) {
  function fail(message) { throw new Error('TeX: ' + message); }
  if (source.length > 32000) fail('Formula too long.');
  let s = source.replace(/%[^\n]*/g, '').trim();
  for (const [left,right] of [['$$','$$'],['$','$'],['\\[','\\]'],['\\(','\\)'],
      ['\\begin{equation}','\\end{equation}'],['\\begin{equation*}','\\end{equation*}']]) {
    if (s.startsWith(left) && s.endsWith(right)) {
      s = s.slice(left.length,-right.length).trim();
      break;
    }
  }
  s = s.replace(/^(?:L|ℒ|\\mathcal\s*\{L\})\s*=\s*/, '');
  const tokens = (s.match(/\\[a-zA-Z]+|\\.|[A-Za-z][A-Za-z0-9]*|\d+|\*\*|\S/g)||[])
    .filter(t => !/^\\(?:left|right|quad|qquad|[,;:! ])$/.test(t));
  const fields = spec.fields || spec.coordinates || [];
  const allowed = new Set([...fields,...(spec.velocities||[]),...(spec.parameters||[])]);
  const greek = /^\\(?:alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)$/i;
  const close = new Map([['{','}'],['(',')'],['[',']']]);
  let pos = 0, depth = 0;
  const peek = () => tokens[pos];
  function take(t) { if (peek() !== t) fail('Expected ' + t); pos++; }
  function symbol(index=false) {
    const t = tokens[pos++];
    if (greek.test(t)) return t.slice(1);
    if (/^[A-Za-z][A-Za-z0-9]*$/.test(t||'') || (index && /^\d+$/.test(t||''))) return t;
    fail('Expected a declared symbol, found ' + (t || 'end of formula'));
  }
  function index() {
    take('_');
    if (peek() !== '{') return symbol(true);
    pos++;
    const i = symbol(true);
    take('}');
    return i;
  }
  function variable(decorated=false) {
    const braces = decorated && peek()==='{';
    if (braces) pos++;
    const base = symbol();
    let sub = peek()==='_' ? index() : null;
    if (braces) take('}');
    if (sub===null && peek()==='_') sub=index();
    const name = sub===null ? base : base+'_'+sub;
    if (allowed.has(name)) return name;
    if (sub!==null && allowed.has(base+sub)) return base+sub;
    fail('Undeclared symbol ' + name + '. Declare components explicitly.');
  }
  function group() {
    const end = close.get(peek());
    if (!end) fail('Expected a grouped expression.');
    pos++;
    const body = expression();
    take(end);
    return '('+body+')';
  }
  function atom() {
    const t = peek();
    if (close.has(t)) return group();
    if (/^\d+$/.test(t||'')) { pos++; return t; }
    if (['\\frac','\\dfrac','\\tfrac'].includes(t)) {
      pos++;
      const numerator=group(), denominator=group();
      return '('+numerator+'/'+denominator+')';
    }
    if (t==='\\dot' || t==='\\partial') {
      pos++;
      const axis = t==='\\dot' ? 't' : index();
      const field = variable(true);
      const n = fields.indexOf(field);
      if (n<0) fail('Derivative requires a field or coordinate.');
      if (axis==='t' || axis==='0') {
        if (!spec.velocities?.[n]) fail('Declare the velocity for '+field);
        return spec.velocities[n];
      }
      if (!spec.spatial_coordinates?.includes(axis)) fail('Unknown spatial coordinate '+axis);
      return 'D('+field+','+axis+')';
    }
    if (t==='D' && tokens[pos+1]==='(' && !allowed.has('D')) {
      pos+=2;
      const body=expression();
      take(',');
      const axis=symbol();
      take(')');
      if (!spec.spatial_coordinates?.includes(axis)) fail('Unknown spatial coordinate '+axis);
      return 'D('+body+','+axis+')';
    }
    return variable();
  }
  function expression() {
    if (++depth>64) fail('Too many nested groups.');
    let result='';
    do {
      if (peek()==='-' || peek()==='+') result+=tokens[pos++];
      let term=atom();
      if (['^','**'].includes(peek())) {
        pos++;
        term+='**('+atom()+')';
        if (['^','**'].includes(peek())) fail('Group nested powers.');
      }
      result+=term;
      if (!peek() || [')',']','}',','].includes(peek())) break;
      if (['*','/','\\times','\\cdot'].includes(peek())) {
        result+=tokens[pos++]==='/'?'/':'*';
      } else if (!['+','-'].includes(peek())) result+='*';
    } while (true);
    depth--;
    return result;
  }
  const result=expression();
  if (peek()) fail('Unexpected '+peek());
  return result;
}

function normalizeFormula(spec, force=false) {
  const key = 'lagrangian' in spec ? 'lagrangian' : 'density';
  const value = spec[key];
  if (typeof value==='string' && (force || /[\\^{}=$]/.test(value))) {
    return {...spec,[key]:parseTexFormula(value,spec)};
  }
  return spec;
}
if (typeof module!=='undefined') module.exports={normalizeFormula,parseTexFormula};

if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
  function convert(source) {
    clearCurrentResult();
    $('error').textContent='';
    try {
      if(covariantMode){
        $('covariant-density').value=source;
        $('covariant-preview').click();
        return;
      }
      const spec=rawSpec();
      const key=$('mode').value==='mechanical'?'lagrangian':'density';
      const value=parseTexFormula(source ?? spec[key],spec);
      if (jsonMode) $('spec').value=JSON.stringify({...spec,[key]:value},null,2);
      else $('density').value=value;
    } catch (e) {
      $('error').textContent=e.message+' Input unchanged.';
    }
  }
  $('tex-convert').onclick=()=>convert();
  $('tex-file').onchange=async event=>{
    const file=event.target.files[0];
    if (!file) return;
    event.target.value='';
    if (file.size>128000) {
      $('error').textContent='Select a single formula under 128 KB.';
      return;
    }
    try { convert(await file.text()); }
    catch (e) { $('error').textContent=e.message; }
  };
});
