// Desktop stand-in for the website's live.js (a live connection to the website for new messages and
// typing). The desktop checks for new messages every so often instead, so this never connects.
export const connected = () => false;
export function startLive() {}
export function restartLive() {}
