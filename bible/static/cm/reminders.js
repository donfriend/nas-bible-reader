// Desktop stand-in for the website's reminders.js: phone notifications are a website (home screen app)
// feature, so Home's "turn on the daily reminder" nudge doesn't appear in the desktop app.
export const supported = () => false;
export async function state() { return { on: false }; }
export function panel() { return document.createElement("div"); }
