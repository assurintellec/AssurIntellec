// Compare normalized copies only. The original password goes to the existing password service.
const personal = [
  ['phone','mobile number'], ['name','name'], ['email','email address'],
  ['company','organisation'], ['address','street address'], ['city','city'],
  ['state','state or region'], ['postal','postal code'], ['country','country'],
  ['id','client ID']
];
function folded(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,'');
}
export function passwordProblem(value,profile={}) {
  if (typeof value !== 'string' || value.length>128) return 'Use a password of 15 to 128 characters.';
  const key = folded(value);
  const chunks = new Set();
  const chars = Array.from(key);
  for(let i=3;i<chars.length;i++) chunks.add(chars.slice(i-3,i+1).join(''));
  for (const [field,label] of personal) {
    if (!profile[field]) continue;
    const source=Array.from(folded(profile[field]));
    for(let i=3;i<source.length;i++){
      if(chunks.has(source.slice(i-3,i+1).join('')))
        return 'Your password contains 4 or more consecutive '+(field==='phone'?'digits':'characters')+' from your '+label+'. Choose a different password.';
    }
  }
  if (Array.from(value.trim()).length<15) return 'Use at least 15 characters, excluding spaces at the ends.';
  if (/^(.{1,4})\1+$/us.test(value.trim()) || /^(?:password|letmein|qwerty|welcome|assurintellec|1234567890)+\d*$/i.test(key))
    return 'Choose a less predictable password. Avoid repeated patterns and common passwords.';
  return '';
}
