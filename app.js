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
  const findings = [...document.querySelectorAll('[data-finding]')];
  const mapNodes = [...document.querySelectorAll('[data-map]')];
  const empty = document.querySelector('#empty');
  const data = {
    all: ['OVERVIEW / CRITICAL FINDINGS','Three critical blockers.','The report has additional non-critical findings and manual requirements. No automatic candidate passed.'],
    3001001: ['NOTE 3001001 / VERSION 3','Manual review required.','Fixture says manual post activity required; exact-version prerequisite for 3001002. Note implementation is not automatic.'],
    3001002: ['NOTE 3001002 / VERSION 1','Kernel minimum not met.','Requires restart and manual pre activity. The documented conflict is with 3001004.'],
    3001003: ['NOTE 3001003 / VERSION 2','Component minimum not met.','Requires 3001002 v1 and TCI readiness; marked irreversible. Confirm actual rollback arrangements.'],
    3001004: ['NOTE 3001004 / VERSION 1','Conflicts with 3001002.','The fictional report identifies conflict with 3001002 in the same plan.']
  };
  function filter(note) {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.note === note)));
    mapNodes.forEach(n=>n.classList.toggle('selected',n.dataset.map===note));
    findings.forEach(f => {f.hidden = note!=='all' && f.dataset.finding !== note;});
    empty.hidden = findings.some(f => !f.hidden);
    const [label,heading,detail]=data[note];
    document.querySelector('#inspect-label').textContent=label;
    document.querySelector('#inspect-heading').textContent=heading;
    document.querySelector('#inspect-detail').textContent=detail;
    if (window.gsap && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const panel=document.querySelector('.plan-inspector');
      window.gsap.killTweensOf(panel);
      window.gsap.fromTo(panel,{x:7,opacity:.78},{x:0,opacity:1,duration:.27,ease:'power2.out',clearProps:'transform,opacity'});
    }
  }
  buttons.forEach(b=>b.addEventListener('click',()=>filter(b.dataset.note)));
})();
