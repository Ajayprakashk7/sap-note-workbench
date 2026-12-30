(() => {
  'use strict';
  const config=JSON.parse(document.getElementById('repo-data').textContent);
  const $=id=>document.getElementById(id);
  const repo='https://api.github.com/repos/'+config.repo;
  const update=(id,value)=>{if(typeof value==='string'||typeof value==='number')$(id).textContent=String(value)};
  const fmt=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):null};
  const get=async url=>{const r=await fetch(url,{headers:{Accept:'application/vnd.github+json'},cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error(String(r.status));return r.json()};
  async function refresh() {
    const results=await Promise.allSettled([get(repo),get(repo+'/releases/latest'),get(repo+'/commits/'+encodeURIComponent(config.branch))]);
    if(results[0].status==='fulfilled'){
      const v=results[0].value;update('stars',v.stargazers_count);update('forks',v.forks_count);
      if(typeof v.default_branch==='string'&&v.default_branch.length<120) $('latest-source').href='https://github.com/'+config.repo+'/tree/'+encodeURIComponent(v.default_branch);
    }
    if(results[1].status==='fulfilled'){
      const v=results[1].value;update('release',v.tag_name);
    }
    if(results[2].status==='fulfilled'){
      const v=results[2].value;if(/^[a-f0-9]{40}$/.test(v.sha)){update('head',v.sha.slice(0,8));$('head-link').href='https://github.com/'+config.repo+'/commit/'+v.sha}
      const date=fmt(v.commit?.committer?.date);if(date)update('changed',date);
    }
    const count=results.filter(x=>x.status==='fulfilled').length;
    update('freshness',count===3?'Live repository metadata · refreshed '+new Date().toISOString().slice(0,10):count===0?'GitHub unavailable or rate limited. Showing publication snapshot.':'Partially refreshed; unavailable fields retain publication snapshot.');
  }
  $('copy').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText($('command').textContent);update('copy-status','Copied source commands.')}
    catch{update('copy-status','Select the commands below to copy manually.')}
  });
  refresh();
})();
(() => {
  const buttons = [...document.querySelectorAll('[data-note]')];
  const mapNodes = [...document.querySelectorAll('[data-map]')];
  const list = document.querySelector('#findings-list');
  list.setAttribute('tabindex','0');
  list.setAttribute('aria-label','Fixture findings');
  const initial = list.innerHTML;
  const fixture = JSON.parse(document.getElementById('fixture-data').textContent);
  const heading = document.querySelector('#inspect-heading');
  const detail = document.querySelector('#inspect-detail');
  const label = document.querySelector('#inspect-label');
  const versions = {'3001001':'3','3001002':'1','3001003':'2','3001004':'1'};
  function renderFinding(f) {
    const item = document.createElement('div');
    item.className='finding';
    item.dataset.finding=f.note;
    const code = document.createElement('span');
    code.className='mono'; code.textContent=f.rule;
    const body = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent=(f.system ? f.system+' · ' : '')+f.severity.toUpperCase();
    const text = document.createElement('small'); text.textContent=f.message;
    body.append(title,text); item.append(code,body); return item;
  }
  function filter(note) {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.note === note)));
    mapNodes.forEach(n=>n.classList.toggle('selected',n.dataset.map===note));
    if(note==='all'){
      list.innerHTML=initial;
      label.textContent='OVERVIEW / 3 SELECTED CRITICAL FINDINGS';
      heading.textContent='12 critical findings.';
      detail.textContent='3 of 12 critical findings shown. 9 scoped manual review activities; no automatic candidate passed.';
    } else {
      const findings=fixture.findings.filter(f=>f.note===note);
      const critical=findings.filter(f=>f.severity==='critical').length;
      label.textContent='NOTE '+note+' / VERSION '+versions[note];
      heading.textContent=findings.length+' findings · '+critical+' critical.';
      detail.textContent='Actual v1.3.1 fixture findings. No automatic candidate passed; review the complete report before any decision.';
      list.replaceChildren(...findings.map(renderFinding));
    }
    list.scrollTop=0;
    if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const panel=document.querySelector('.plan-inspector');
      window.gsap.killTweensOf(panel);
      window.gsap.fromTo(panel,{x:7,opacity:.78},{x:0,opacity:1,duration:.27,ease:'power2.out',clearProps:'transform,opacity'});
    }
  }
  buttons.forEach(b=>b.addEventListener('click',()=>filter(b.dataset.note)));
})();
