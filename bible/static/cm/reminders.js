// Desktop stand-in for the website's reminders.js: notifications are a website (home screen app)
// feature, so Home's "turn on the daily reminder" nudge doesn't appear in the desktop app. Reminders
// and worship alarms you set here are still saved to your account and go to your phone (elsewhere).
export const supported = () => false;
export const elsewhere = true;
export async function state() { return { on: false }; }
export function panel() { return document.createElement("div"); }
