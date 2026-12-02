/** Carries the drafted message from Questions to Share, in memory only. */
let note = '';
export const setShareNote = (n: string) => {
  note = n;
};
export const takeShareNote = () => note;
