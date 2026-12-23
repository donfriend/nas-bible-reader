// Desktop stand-in for the website's plans.js. The desktop keeps reading plans in its own Plans page,
// so the feed's "your reading plan" cards are left out here (load() says there's nothing to load).
export async function load() { throw new Error("Reading plans live on the Plans page here."); }
export const catalog = () => ({ cats: [], plans: [] });
export const plan = () => null;
export const schedule = () => [];
export const dayTitle = () => "";
export const describe = () => "";
export const status = () => ({});
