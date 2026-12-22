// What a leaderboard name can be: characters Suhaan Hand can draw, and nothing rude.
// A blunt filter: whatever gets past it, tools/leaderboard.py hides.
const ANYWHERE = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'bitch', 'whore', 'wank', 'bollock', 'asshole', 'arsehole', 'dickhead', 'penis', 'vagina', 'hitler', 'rapist', 'paedo', 'pedophile', 'retard', 'pussy', 'blowjob', 'porn', 'jizz'];
const WHOLE = ['ass', 'arse', 'cock', 'dick', 'tit', 'tits', 'cum', 'fag', 'slut', 'twat', 'nazi', 'rape', 'sex', 'anal', 'anus', 'kkk', 'spic', 'chink', 'kike', 'paki', 'coon', 'tranny', 'prick', 'piss'];
const plain = s => s.toLowerCase().replace(/[0134578@$!]/g, c => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' })[c]);

export function nameProblem(name) {
  if (name.length < 2 || name.length > 16) return 'Pick a name of 2 to 16 characters.';
  if (!/^[A-Za-z0-9 ._'!-]+$/.test(name) || !/[A-Za-z0-9]/.test(name)) return 'Plain letters, numbers and spaces only, please.';
  const p = plain(name).replace(/scunthorpe|penistone|swank/g, 'ok'), run = p.replace(/[^a-z]/g, ''), once = run.replace(/(.)\1+/g, '$1');
  if (ANYWHERE.some(w => run.includes(w) || once.includes(w.replace(/(.)\1+/g, '$1'))) || WHOLE.includes(run) || p.split(/[^a-z]+/).some(w => WHOLE.includes(w))) return 'Not that one. Try another name.';
  return '';
}
