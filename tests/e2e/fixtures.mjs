const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

export function searchCard({ vid, title, handle = null, name = "", collab = null, stack = false, linkless = false, noName = false }) {
  const link = handle && !linkless ? `href="/${handle}"` : "";
  const nameHtml = noName ? "" : `<a class="yt-simple-endpoint" ${link}>${esc(name)}</a>`;
  return `<ytd-video-renderer data-qa="${vid}"><div id="dismissible">
  <ytd-thumbnail><a id="thumbnail" href="/watch?v=${vid}">thumb</a></ytd-thumbnail>
  <div class="text-wrapper"><div id="meta"><h3><a id="video-title" title="${esc(title)}" href="/watch?v=${vid}">${esc(title)}</a></h3></div>
  <div id="channel-info">
    <a id="channel-thumbnail" ${link} ${collab ? "hidden" : ""}>avatar</a>
    <div id="avatar" ${stack ? "" : "hidden"}>${stack ? '<yt-avatar-stack-view-model role="button" aria-label="Collaboration channels"></yt-avatar-stack-view-model>' : ""}</div>
    <div id="attributed-channel-name" ${collab ? "" : "hidden"}>${collab ? `<yt-text-view-model><span role="text"><span>${esc(collab)}</span></span></yt-text-view-model>` : ""}</div>
    <ytd-channel-name id="channel-name" ${collab ? "hidden" : ""}><div id="text-container"><yt-formatted-string id="text">${collab ? "" : nameHtml}</yt-formatted-string></div></ytd-channel-name>
  </div></div></div></ytd-video-renderer>`;
}

export function lockup({ vid, title, spans = [], stack = false }) {
  const row = spans.map((s, i) => (i ? `<span aria-hidden="true"></span>` : "") + `<span dir="auto" role="text">${esc(s)}</span>`).join("");
  return `<yt-lockup-view-model data-qa="${vid}"><div>
  <a href="/watch?v=${vid}" aria-hidden="true">thumb</a>
  <div><yt-lockup-metadata-view-model><div>${stack ? '<yt-avatar-stack-view-model role="button"></yt-avatar-stack-view-model>' : ""}</div>
  <div><h3 title="${esc(title)}"><a href="/watch?v=${vid}"><span role="text">${esc(title)}</span></a></h3>
  <div><yt-content-metadata-view-model><div role="group">${row}</div><div role="group"><span aria-label="1 thousand views" role="text">1K</span></div></yt-content-metadata-view-model></div></div>
  </yt-lockup-metadata-view-model></div></div></yt-lockup-view-model>`;
}

export function officialCard({ handle, name }) {
  return `<yt-official-card-view-model data-qa="official1aa"><div><yt-page-header-view-model><div><div><div><h1><span role="text">${esc(name)}</span></h1>
  <yt-content-metadata-view-model><div role="group"><span role="text">${esc(handle)}</span></div></yt-content-metadata-view-model></div>
  <yt-flexible-actions-view-model><div><button-view-model><a href="/${handle}">Visit channel</a></button-view-model></div></yt-flexible-actions-view-model></div></div></yt-page-header-view-model></div></yt-official-card-view-model>`;
}

const STYLE = `<style>ytd-video-renderer,yt-lockup-view-model,yt-official-card-view-model{display:block;min-height:120px;margin:8px;border:1px solid #888;font:14px Roboto,Arial}</style>`;

export function searchPage(cards) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${STYLE}</head><body><ytd-app><ytd-page-manager><ytd-search><ytd-two-column-search-results-renderer><div id="primary"><ytd-section-list-renderer><div id="contents"><ytd-item-section-renderer><div id="contents">${cards.join("\n")}</div></ytd-item-section-renderer></div></ytd-section-list-renderer></div></ytd-two-column-search-results-renderer></ytd-search></ytd-page-manager></ytd-app></body></html>`;
}

export function watchPage(cards) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${STYLE}</head><body><ytd-app><ytd-page-manager><ytd-watch-flexy><div id="columns"><div id="primary"><div id="player">player</div></div><div id="secondary"><div id="related">${cards.join("\n")}</div></div></div></ytd-watch-flexy></ytd-page-manager></ytd-app></body></html>`;
}

export function shelfGridVideo({ vid, title, handle, name, byline = false }) {
  const channelName = `<ytd-channel-name id="channel-name" ${byline ? "hidden" : ""}><div id="container"><div id="text-container"><yt-formatted-string id="text"><a href="/${handle}">${esc(name)}</a></yt-formatted-string></div></div></ytd-channel-name>`;
  const attributed = byline ? `<div id="attributed-channel-name"><yt-text-view-model><span role="text"><span>${esc(name)} and 2 more</span></span></yt-text-view-model></div>` : "";
  return `<ytd-grid-video-renderer data-qa="${vid}" lockup="true" is-search="" style="display:inline-block;vertical-align:top;width:300px;margin:0 8px;font:14px Roboto,Arial"><div id="dismissible">
  <ytd-thumbnail><a aria-hidden="true" id="thumbnail" tabindex="-1" href="/watch?v=${vid}" style="display:block;height:168px;background:#333"></a></ytd-thumbnail>
  <div id="details" style="display:flex;gap:12px;padding-top:12px"><a id="channel-thumbnail" href="/${handle}" aria-label="Go to channel ${esc(name)}" style="flex:none;width:36px;height:36px;border-radius:50%;background:#666"></a><div id="text-metadata"><div id="meta">
  <h3 style="margin:0 0 4px"><a id="video-title" title="${esc(title)}" href="/watch?v=${vid}">${esc(title)}</a></h3>
  <div id="metadata-container"><div id="metadata"><div id="byline-container">${attributed}${channelName}</div><div id="metadata-line"><span>32M</span><span>1y ago</span></div></div></div>
  </div></div></div></div></ytd-grid-video-renderer>`;
}

export function subsLockup({ vid, title, handle, name, views = "14 тыс.", when = "9 ч назад", collab = false, gap = null, notify = false }) {
  const shape = `<yt-avatar-shape style="display:block;width:36px;height:36px"><div role="button" class="ytSpecAvatarShapeHost ytSpecAvatarShapeButton" aria-label="Перейти на канал &quot;${esc(name)}&quot;" style="width:36px;height:36px;border-radius:50%;background:#b9b4aa"></div></yt-avatar-shape>`;
  const avatar = collab ? `<yt-avatar-stack-view-model role="button" aria-label="Collaboration channels" style="display:block;width:36px;height:36px">${shape.replace('role="button" ', "")}</yt-avatar-stack-view-model>` : `<yt-decorated-avatar-view-model style="display:block">${shape}</yt-decorated-avatar-view-model>`;
  return `<ytd-rich-item-renderer data-qa="${vid}" style="display:block;width:526px;${gap === null ? "padding-bottom:22px" : `margin-bottom:${gap}px`}"><div id="content"><yt-lockup-view-model><div class="ytLockupViewModelHost ytLockupViewModelVertical">
  <a href="/watch?v=${vid}" aria-hidden="true" class="thumb" style="display:block;height:296px;border-radius:12px;background:#d6d3cc"></a>
  <div class="ytLockupViewModelMetadata"><yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost ytLockupMetadataViewModelVertical" style="position:relative;display:flex;padding-top:12px">
  <div class="ytLockupMetadataViewModelAvatar" style="flex:none;margin-right:8px">${avatar}</div>
  <div class="text" style="flex:1;min-width:0;padding-right:118px"><h3 title="${esc(title)}" style="margin:0 0 2px;font-size:16px;line-height:22px;font-weight:500;white-space:nowrap;overflow:hidden"><a href="/watch?v=${vid}" style="color:inherit;text-decoration:none"><span role="text">${esc(title)}</span></a></h3>
  <yt-content-metadata-view-model class="ytContentMetadataViewModelHost" style="display:block"><div role="group" class="ytContentMetadataViewModelMetadataRow ytContentMetadataViewModelMetadataRowWrap" style="display:flex;align-items:center;height:20px;font-size:14px;white-space:nowrap;color:#606060">
  <span class="ytContentMetadataViewModelMetadataText" role="text" style="flex:none"><span class="ytAttributedStringHost"><a class="ytAttributedStringLink" href="/${handle}" style="color:inherit;text-decoration:none">${esc(name)}</a></span></span>
  <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter" style="width:0;margin:0 4px"></span>
  <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon" style="flex:none;width:12px;height:12px;margin-right:4px;background:#606060"></span>
  <span class="ytContentMetadataViewModelMetadataText" role="text" style="flex:none">${esc(views)}</span>
  <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter" style="width:0;margin:0 4px"></span>
  <span class="ytContentMetadataViewModelMetadataText" role="text" style="flex:none">${esc(when)}</span></div></yt-content-metadata-view-model>${notify ? '<button class="notify" style="display:block;margin-top:8px;height:36px;padding:0 16px;border:0;border-radius:18px;background:#f2f2f2;font:500 14px Roboto,Arial">Прислать уведомление</button>' : ""}</div>
  <div class="menu" style="position:absolute;right:-10px;top:6px"><button class="kebab" aria-label="Action menu" style="width:40px;height:40px;border:0;border-radius:50%;background:transparent">⋮</button></div>
  </yt-lockup-metadata-view-model></div></div></yt-lockup-view-model></div></ytd-rich-item-renderer>`;
}

export function subsPage(cards) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>body{margin:0;font-family:Roboto,Arial,sans-serif}ytd-app{display:block;padding-left:240px}ytd-rich-grid-renderer #contents{display:grid;grid-template-columns:repeat(3,526px);column-gap:16px;row-gap:0;padding:24px}</style></head><body><ytd-app><ytd-page-manager><ytd-browse page-subtype="subscriptions"><ytd-rich-grid-renderer><div id="contents">${cards.join("\n")}</div></ytd-rich-grid-renderer></ytd-browse></ytd-page-manager></ytd-app></body></html>`;
}

export function searchShelf(cards) {
  return `<ytd-shelf-renderer><yt-horizontal-list-renderer><div id="items" style="white-space:nowrap">${cards.join("")}</div></yt-horizontal-list-renderer></ytd-shelf-renderer>`;
}

export async function serve(context, url, html) {
  await context.route(url, (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }));
}

export function gridLockup({ vid, title, handle, name, rest = [], badge = true }) {
  const parts = rest.map((s, i) => `${i ? '<span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> • </span>' : '<span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"><svg viewBox="0 0 24 24"></svg></span>'}<span class="ytContentMetadataViewModelMetadataText" dir="auto" role="text">${esc(s)}</span>`).join("");
  return `<ytd-rich-item-renderer data-qa="${vid}"><div id="content"><yt-lockup-view-model><div>
  <a href="/watch?v=${vid}" aria-hidden="true" class="thumb">thumb</a>
  <div class="meta"><a class="avatar" href="/${handle}">av</a><yt-lockup-metadata-view-model><div class="text">
  <h3 title="${esc(title)}"><a href="/watch?v=${vid}"><span role="text">${esc(title)}</span></a></h3>
  <yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow" role="group"><span class="ytContentMetadataViewModelMetadataText" dir="auto" role="text">${esc(name)}</span>${badge ? '<span class="ytIconWrapperHost ytContentMetadataViewModelIcon" aria-label="Verified"><svg viewBox="0 0 24 24"></svg></span>' : ""}${parts}</div></yt-content-metadata-view-model></div>
  <button class="kebab" aria-label="Action menu">⋮</button></yt-lockup-metadata-view-model></div></div></yt-lockup-view-model></div></ytd-rich-item-renderer>`;
}

const GRID_STYLE = `<style>
body{margin:0;font:14px Roboto,Arial}
ytd-rich-grid-renderer #contents{display:flex;flex-wrap:wrap;gap:16px;padding:16px}
ytd-rich-item-renderer{display:block;width:537px}
.thumb{display:block;height:200px;background:#333}
.meta{display:flex;gap:12px;padding-top:12px}
.avatar{flex:none;width:36px;height:36px;border-radius:50%;background:#666;font-size:0}
yt-lockup-metadata-view-model{position:relative;display:block;width:521px}
yt-lockup-metadata-view-model .text{width:481px}
h3{margin:0 0 4px;font-size:16px}
.ytContentMetadataViewModelMetadataRow{display:flex;flex-wrap:nowrap;overflow:hidden;align-items:center;height:20px}
.ytContentMetadataViewModelMetadataRow>span{display:block;white-space:nowrap;flex:none}
.ytIconWrapperHost{width:14px;height:14px;margin:0 4px}
.kebab{position:absolute;top:0;right:0;width:40px;height:40px;border:0;border-radius:50%;background:#444;color:#fff}
</style>`;

export function gridPage(cards, subtype = "subscriptions") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${GRID_STYLE}</head><body><ytd-app><ytd-page-manager><ytd-browse page-subtype="${subtype}"><ytd-rich-grid-renderer><div id="contents">${cards.join("\n")}</div></ytd-rich-grid-renderer></ytd-browse></ytd-page-manager></ytd-app></body></html>`;
}

const META = `<style>
body{margin:0;font:14px Roboto,Arial}
.grid{display:flex;flex-wrap:wrap;gap:16px;padding:16px;align-items:flex-start}
.thumb{display:block;background:#333}
yt-lockup-metadata-view-model{position:relative;display:flex}
.text{display:flex;flex-direction:column;min-width:0}
h3{margin:0 0 2px;font-size:16px;line-height:22px}
[role=group]{display:flex;flex-wrap:nowrap;overflow:hidden;align-items:center;height:20px;line-height:20px}
[role=group]>span{display:block;white-space:nowrap;flex:none}
[role=group]>.name{flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;min-width:0}
.badge{width:14px;height:14px;margin:0 4px;background:#999;border-radius:50%}
.menu{position:absolute}
.menu button{width:40px;height:40px;border:0;border-radius:50%;background:#444;color:#fff;padding:0}
</style>`;

function metaRows({ name, badge, rest }) {
  const first = `<div role="group"><span class="name">${esc(name)}</span>${badge ? '<span class="badge" aria-label="Verified"></span>' : ""}</div>`;
  return first + rest.map((s) => `<div role="group"><span role="text">${esc(s)}</span></div>`).join("");
}

export function shelfLockup({ vid, title, handle, name, badge = true, rest = ["Updated yesterday", "View full podcast"], width = 163, menu = true }) {
  return `<ytd-rich-item-renderer data-qa="${vid}" style="display:block;width:${width}px"><div id="content"><yt-lockup-view-model><div>
  <a href="/playlist?list=PL${vid}" class="thumb" style="height:${Math.round(width * 0.56)}px" aria-hidden="true">thumb</a>
  <a href="/${handle}" hidden>channel</a>
  <yt-lockup-metadata-view-model style="width:${width}px;margin-top:12px"><div class="text">
  <h3 title="${esc(title)}"><a href="/playlist?list=PL${vid}"><span role="text">${esc(title)}</span></a></h3>
  <yt-content-metadata-view-model>${metaRows({ name, badge, rest })}</yt-content-metadata-view-model></div>
  <div class="menu" style="right:-10px;top:-6px">${menu ? '<button class="kebab" aria-label="More actions">⋮</button>' : ""}</div></yt-lockup-metadata-view-model></div></yt-lockup-view-model></div></ytd-rich-item-renderer>`;
}

const rows = ({ rowGap = null, width = null, clip = false } = {}) => (rowGap === null && width === null && !clip ? "" : `<style>.grid{${rowGap === null ? "" : `row-gap:${rowGap}px;`}${width === null ? "" : `width:${width}px;`}${clip ? "overflow:hidden;padding-bottom:0;" : ""}}</style>`);

export function shelfPage(cards, opts) {
  const next = opts?.clip ? '<ytd-rich-shelf-renderer><div style="height:60px;margin-top:40px;background:#555">next shelf</div></ytd-rich-shelf-renderer>' : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${META}${rows(opts)}</head><body><ytd-app><ytd-page-manager><ytd-browse><ytd-rich-shelf-renderer><div class="grid">${cards.join("\n")}</div></ytd-rich-shelf-renderer>${next}</ytd-browse></ytd-page-manager></ytd-app></body></html>`;
}

export function watchGridLockup({ vid, title, handle, name, badge = true, rest = ["1.2M views • 3 years ago"], width = 283 }) {
  return `<yt-lockup-view-model data-qa="${vid}" style="display:block;width:${width}px"><div>
  <a href="/watch?v=${vid}" class="thumb" style="height:${Math.round(width * 0.56)}px" aria-hidden="true">thumb</a>
  <a href="/${handle}" hidden>channel</a>
  <yt-lockup-metadata-view-model style="width:${width}px;margin-top:12px"><div class="text" style="width:${width - 45}px">
  <h3 title="${esc(title)}"><a href="/watch?v=${vid}"><span role="text">${esc(title)}</span></a></h3>
  <yt-content-metadata-view-model>${metaRows({ name, badge, rest })}</yt-content-metadata-view-model></div>
  <div class="menu" style="right:0;bottom:0"><button class="kebab" aria-label="More actions">⋮</button></div></yt-lockup-metadata-view-model></div></yt-lockup-view-model>`;
}

export function watchGridPage(cards, opts) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${META}${rows(opts)}</head><body><ytd-app><ytd-page-manager><ytd-watch-grid><div id="primary"><div id="player" style="height:200px">player</div>
  <ytd-watch-next-secondary-results-renderer><div class="grid">${cards.join("\n")}</div></ytd-watch-next-secondary-results-renderer></div></ytd-watch-grid></ytd-page-manager></ytd-app></body></html>`;
}

export function realLockup({ vid, title, handle, name, views, avatar = true, badge = true }) {
  const row2 = views.map((s, i) => `${i ? '<span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> • </span>' : ""}<span class="ytContentMetadataViewModelMetadataText" dir="auto" role="text">${esc(s)}</span>`).join("");
  return `<ytd-rich-item-renderer data-qa="${vid}"><div id="content"><yt-lockup-view-model><div>
  <a href="/watch?v=${vid}" aria-hidden="true" class="thumb"></a>
  <div class="meta">${avatar ? `<a class="avatar" href="/${handle}">av</a>` : `<a href="/${handle}" hidden>channel</a>`}<yt-lockup-metadata-view-model><div class="text">
  <h3 title="${esc(title)}"><a href="/watch?v=${vid}"><span role="text">${esc(title)}</span></a></h3>
  <yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow" role="group"><span class="ytContentMetadataViewModelMetadataText" dir="auto" role="text">${esc(name)}</span>${badge ? '<span class="ytIconWrapperHost ytContentMetadataViewModelIcon" aria-label="Verified"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.7 14.3-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7Z"/></svg></span>' : ""}</div>
  <div class="ytContentMetadataViewModelMetadataRow" role="group">${row2}</div></yt-content-metadata-view-model></div>
  <button class="kebab" aria-label="Action menu"><svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="5" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="19" r="2" fill="currentColor"/></svg></button></yt-lockup-metadata-view-model></div></div></yt-lockup-view-model></div></ytd-rich-item-renderer>`;
}

const COLS = { 1000: [3, 72], 1280: [4, 72], 1728: [4, 240] };
export function realPage(cards, { subtype = "home", width = 1280, dark = false } = {}) {
  const [n, guide] = COLS[width];
  const w = Math.floor((width - guide - 48 - (n - 1) * 16) / n);
  const style = `<style>
html{font-size:10px}
body{margin:0;font-family:Roboto,Arial,sans-serif;background:#fff;color:#0f0f0f}
html[dark] body{background:#0f0f0f;color:#f1f1f1}
ytd-app{display:block;padding-left:${guide}px}
ytd-rich-grid-renderer #contents{display:grid;grid-template-columns:repeat(${n},${w}px);column-gap:16px;row-gap:40px;padding:24px}
ytd-rich-item-renderer{display:block;width:${w}px}
.thumb{display:block;aspect-ratio:16/9;border-radius:12px;background:#d6d3cc}
html[dark] .thumb{background:#3a3a3a}
.meta{display:flex;padding-top:12px}
.avatar{flex:none;width:36px;height:36px;margin-right:12px;border-radius:50%;background:#b9b4aa;font-size:0}
html[dark] .avatar{background:#5a5a5a}
yt-lockup-metadata-view-model{position:relative;display:block;flex:1;min-width:0}
.text{padding-right:24px}
h3{margin:0 0 4px;font-size:1.6rem;line-height:2.2rem;font-weight:500;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
h3 a{color:inherit;text-decoration:none}
yt-content-metadata-view-model{display:block}
.ytContentMetadataViewModelMetadataRow{display:flex;align-items:center;font-size:1.4rem;line-height:2rem;color:#606060;white-space:nowrap;overflow:hidden}
html[dark] .ytContentMetadataViewModelMetadataRow{color:#aaa}
.ytContentMetadataViewModelMetadataRow>span{display:block;flex:none}
.ytContentMetadataViewModelMetadataRow>span:first-child{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.ytContentMetadataViewModelDelimiter{margin:0 4px}
.ytIconWrapperHost{width:14px;height:14px;margin-left:4px}
.ytIconWrapperHost svg{width:14px;height:14px;display:block}
.kebab{position:absolute;top:-6px;right:-8px;width:40px;height:40px;padding:8px;border:0;border-radius:50%;background:transparent;color:inherit;opacity:0}
ytd-rich-item-renderer:hover .kebab{opacity:1}
#video-preview{position:absolute;z-index:2000;display:none;border-radius:12px;background:rgba(20,20,20,.82);color:#fff;font:12px Roboto,Arial;align-items:center;justify-content:center}
#video-preview a{position:absolute;inset:0;opacity:0}
</style>`;
  const preview = `<script>
(() => {
  const pv = document.createElement("div"); pv.id = "video-preview"; pv.innerHTML = '<span>hover preview</span><a href="/watch?v=preview"></a>';
  addEventListener("DOMContentLoaded", () => document.querySelector("ytd-app").append(pv));
  let t = 0, cur = null;
  addEventListener("mousemove", (e) => {
    const hit = [...document.querySelectorAll(".thumb")].find((th) => { const r = th.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
    if (hit === cur) return;
    cur = hit; clearTimeout(t); pv.style.display = "none";
    if (!hit) return;
    t = setTimeout(() => { const r = hit.getBoundingClientRect(); Object.assign(pv.style, { display: "flex", left: r.left + scrollX + "px", top: r.top + scrollY + "px", width: r.width + "px", height: r.height + "px" }); }, 300);
  }, true);
})();
</script>`;
  return `<!doctype html><html lang="en"${dark ? " dark" : ""}><head><meta charset="utf-8">${style}${preview}</head><body><ytd-app><ytd-page-manager><ytd-browse page-subtype="${subtype}"><ytd-rich-grid-renderer><div id="contents">${cards.join("\n")}</div></ytd-rich-grid-renderer></ytd-browse></ytd-page-manager></ytd-app></body></html>`;
}

export function sideLockup({ vid, title, handle, name, rest = ["1.2M views", "3 years ago"], lines = 2 }) {
  return `<yt-lockup-view-model data-qa="${vid}" style="display:block;position:relative;margin-bottom:8px"><div style="display:flex">
  <a href="/watch?v=${vid}" class="thumb" style="flex:none;width:168px;height:94px;margin-right:8px;border-radius:8px" aria-hidden="true">thumb</a>
  <yt-lockup-metadata-view-model style="flex:1;min-width:0;padding-right:24px;align-items:flex-start"><div class="text">
  <h3 title="${esc(title)}" style="font-size:14px;line-height:20px;max-height:${lines * 20}px;overflow:hidden"><a href="/watch?v=${vid}"><span role="text">${esc(title)}</span></a></h3>
  <a href="/${handle}" hidden>channel</a>
  <yt-content-metadata-view-model style="font-size:12px">${metaRows({ name, badge: false, rest: [rest.join(" • ")] })}</yt-content-metadata-view-model></div>
  </yt-lockup-metadata-view-model></div><div class="menu" style="right:0;bottom:0"><button class="kebab" aria-label="More actions">⋮</button></div></yt-lockup-view-model>`;
}

export function sidePage(cards) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${META}<style>[role=group]{height:18px;line-height:18px}#columns{display:flex;gap:24px;padding:24px}#primary{width:840px;height:600px;background:#222}#secondary{width:352px}</style></head><body><ytd-app><ytd-page-manager><ytd-watch-flexy><div id="columns"><div id="primary"><div id="player">player</div></div><div id="secondary"><div id="related"><ytd-watch-next-secondary-results-renderer><div id="items">${cards.join("\n")}</div></ytd-watch-next-secondary-results-renderer></div></div></div></ytd-watch-flexy></ytd-page-manager></ytd-app></body></html>`;
}
