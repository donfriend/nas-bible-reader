// What kind of rehearsal link a song has, and a YouTube link's video id (for youtube-nocookie embeds).
export function youtubeId(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const h = u.hostname.replace(/^www\.|^m\./, "");
  let id = null;
  if (h === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (h === "youtube.com" || h === "music.youtube.com" || h === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else { const m = /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(u.pathname); if (m) id = m[1]; }
  }
  return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null;
}

// What kind of practice link this is, for its icon and label.
export function linkKind(url) {
  let h = "";
  try { h = new URL(url).hostname.replace(/^www\./, ""); } catch { return "link"; }
  if (youtubeId(url)) return "youtube";
  if (h.endsWith("spotify.com")) return "spotify";
  if (h === "music.apple.com" || h.endsWith(".apple.com")) return "apple";
  if (h.endsWith("multitracks.com")) return "multitracks";
  return "link";
}
