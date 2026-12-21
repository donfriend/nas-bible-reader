// Privacy policy: plain words about what the app keeps and why.
import { el, clear } from "../util.js";

const UPDATED = "December 21, 2026";

export async function render(view) {
  const h = (t) => el("h2", t);
  const p = (t) => el("p", t);
  const li = (t) => el("li", t);
  clear(view, el("article.panel.legal",
    el("h1", "Privacy policy"),
    el("p.hint", "The Holy Bible, from Friend Family Ministries · Last updated " + UPDATED),
    p("The Holy Bible is free. There are no ads, and we never sell or share your information. Reading, listening and searching work without an account."),
    h("What we keep"),
    el("ul",
      li("Without an account: your settings, bookmarks and notes stay in your own browser or computer. We don't receive them."),
      li("With an account: your email address, and the study items you choose to save (bookmarks, highlights, notes, reading plans, prayer list, devotional progress), so they sync across your devices."),
      li("If you sign in with Google: your name and email address from Google, used only to create and sign in to your account."),
      li("Community, if you use it: your display name and handle, the friends you add, the posts you share, and your reactions. Posts are seen by the people you share them with.")),
    h("What we don't do"),
    el("ul",
      li("No advertising, no tracking for marketing, and no selling or renting of your information."),
      li("We don't look through your notes or prayers for any reason other than those below.")),
    h("Who can see your account"),
    p("Friend Family Ministries administrators can access account data, including notes and prayer requests, to provide support, keep the community safe and comply with the law. Each time they do, it is logged."),
    h("Who helps us run it"),
    p("Accounts are handled by Supabase. The website and its data run on Cloudflare. Audio and videos are streamed from our audio site and from YouTube (BibleProject videos). These services process data only to provide the app."),
    h("Your choices"),
    el("ul",
      li("You can use the app without an account."),
      li("You can download your study items as a backup from Settings, and clear them from a device there."),
      li("To delete your account and everything synced with it, email us and we will remove it."),
      li("Reported Community posts may be reviewed and removed.")),
    h("Contact"),
    el("p", "Questions or requests: ", el("a", { href: "mailto:support@friendfamilyministries.org" }, "support@friendfamilyministries.org"), ".")));
  return { title: "Privacy policy" };
}
