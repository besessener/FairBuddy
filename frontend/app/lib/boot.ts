import { withBasePath } from "./basePath";

/**
 * Runs inline in `<head>`, so language, theme and layout are right before the first paint, and
 * somebody who already uses the app skips the landing page. `applyPrefs()` does the same later.
 * `data-line` keeps the space for the line of the trial and the demo, see `OfflineLine`. It is
 * 2 for a task, above which a phone has no such line.
 */
export function bootScript(): string {
  const landing = JSON.stringify(withBasePath("/"));
  const home = JSON.stringify(withBasePath("/groups/"));

  return (
    `(function(r,p,d,l,s,x,m){d=r.dataset;l=location;` +
    `try{s=localStorage;x=s.getItem("fairbuddy.session");` +
    `m=s.getItem("fairbuddy.mode")=="trial";` +
    `if(/\\bdemo=1/.test(l.search)||sessionStorage.getItem("fairbuddy.demo")||m&&!x)d.line=/[?&](new|edit|settle)=/.test(l.search)+1;` +
    `if(l.pathname==${landing}&&(m||x))l.replace(${home});` +
    `p=JSON.parse(s.getItem("fairbuddy.prefs"))||p}catch(e){}` +
    `r.lang=p.lang||(/(?:^|,)(en|de)\\b/i.exec(navigator.languages)||[,"en"])[1].toLowerCase();` +
    `d.theme=/^[ld]/.test(p.theme)?p.theme:matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light";` +
    `d.accent=p.accent||"marigold";` +
    `d.density=p.density||"comfortable";` +
    `if(p.nav)d.nav=p.nav` +
    `})(document.documentElement,{})`
  );
}
