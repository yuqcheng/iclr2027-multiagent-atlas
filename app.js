/* Public snapshot; all filtering and interaction happens in this browser. */
(() => {
  'use strict';
  const data = window.ATLAS_DATA;
  const {papers, categories, meta} = data;
  const cats = Object.fromEntries(categories.map(c => [c.id,c]));
  const byId = new Map(papers.map(p=>[p.id,p]));
  const $ = id => document.getElementById(id);
  const defaults = {scope:'all',decision:'include',acceptance:'all',verification:'all',category:'all',scoreBin:'all',query:'',sort:'verified',page:0};
  let state = {...defaults}, filtered = [], lastFocus = null;
  const scoreLabels = ['1–<1.5','1.5–<2','2–<2.5','2.5–<3','3–<3.5','3.5–4'];
  const scoreBinIndex = mean => mean >= 1 && mean <= 4 ? Math.min(5,Math.floor((mean-1)/.5)) : -1;
  const pageSize = 12;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const verificationLabel = p => ({openreview:'OpenReview 摘要',primary:'主源摘要已核对',mirror:'存档 / 转载已读 · 原站待复核',partial:'摘要截断 · 待补全',conflict:'题名与摘要冲突 · 待核实',project:'作者说明 · 非摘要',title:'摘要尚未读到'}[p.verification]);
  const decisionLabel = value => ({include:'MAS 主清单',borderline:'范围待确认',exclude:'核对后排除'}[value]);
  const el = (tag, cls, text) => { const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e; };
  const link = (text,url,cls) => {const e=el('a',cls,text);e.href=url;e.target='_blank';e.rel='noopener noreferrer';return e;};
  const outcomeLabels={all:'全部',accepted:'已录用',not_accepted:'未录用'};
  const isAccepted=p=>p.acceptance==='accepted';
  const outcomeBadge=p=>{
    const badge=el('span','badge decision-tag '+p.acceptance,outcomeLabels[p.acceptance]);
    badge.title=isAccepted(p)?'OpenReview ID 与录用名单匹配':'未在本次录用名单中找到该 OpenReview ID';
    return badge;
  };
  const rate=(accepted,total)=>total?(100*accepted/total).toFixed(2)+'%':'—';
  const outcomeButtons = [];
  function setupOutcomes(id) {
    for(const [key,label] of Object.entries(outcomeLabels)) {
      const button=el('button','outcome-button '+key);
      button.type='button';button.dataset.outcome=key;
      const number=el('span','outcome-n');
      button.append(el('span','',label),number);
      button.addEventListener('click',()=>update({acceptance:key}));
      $(id).append(button);outcomeButtons.push({button,key,number});
    }
  }
  function renderOutcomes() {
    // Keep a stable denominator when a reader switches between outcomes.
    const rows=selectRows(false,false,true);
    const accepted=rows.filter(isAccepted).length;
    const counts={all:rows.length,accepted,not_accepted:rows.length-accepted};
    for(const {button,key,number} of outcomeButtons) {
      button.setAttribute('aria-pressed',String(key===state.acceptance));
      button.setAttribute('aria-label',outcomeLabels[key]+' '+counts[key]+' 篇');
      number.textContent=counts[key].toLocaleString('en-US');
    }
    $('selection-rate').textContent=rows.length?'当前范围录用率 '+rate(accepted,rows.length):'当前范围暂无论文';
  }
  function selectRows(ignoreCategory=false,ignoreScore=false,ignoreOutcome=false) {
    const terms=state.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return papers.filter(p=>(state.scope==='all'||p.scope===state.scope) &&
      (ignoreOutcome||state.acceptance==='all'||state.acceptance===p.acceptance) &&
      (state.decision==='all'||p.decision===state.decision) &&
      (ignoreCategory||state.category==='all'||p.category===state.category) &&
      (ignoreScore||state.scoreBin==='all'||scoreBinIndex(p.mean)===Number(state.scoreBin)) &&
      (state.verification==='all'||state.verification==='read'&&p.abstractRead||state.verification==='unread'&&!p.abstractRead||state.verification==='verified'&&p.verified||state.verification==='unverified'&&!p.verified||p.verification===state.verification) &&
      terms.every(t=>p.id.toLowerCase()===t||p.number===t.replace(/^#/,'')||p.openreviewUrl.toLowerCase()===t||(p.title+' '+p.summary).toLocaleLowerCase().includes(t)));
  }
  function sortRows(rows) {
    return [...rows].sort((a,b)=>{
      if(state.sort==='verified' && a.verified!==b.verified)return Number(b.verified)-Number(a.verified);
      if(state.sort==='score-desc' && a.mean!==b.mean)return b.mean-a.mean;
      if(state.sort==='score-asc' && a.mean!==b.mean)return a.mean-b.mean;
      return a.title.localeCompare(b.title,'en');
    });
  }
  function update(next) {state={...state,...next,page:0};sync();render();}
  function sync() {
    document.querySelectorAll('[data-scope]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scope===state.scope)));
    for(const id of ['decision','verification','query','sort'])$(id).value=state[id];
  }
  function renderCategories() {
    const rows=selectRows(true,true), list=$('category-list');list.replaceChildren();
    const all=[{id:'all',name:'全部方向',color:'#aabbd2'},...categories];
    for(const c of all) {
      const n=c.id==='all'?rows.length:rows.filter(p=>p.category===c.id).length;
      const b=el('button','category-button');b.type='button';b.setAttribute('aria-pressed',String(state.category===c.id));b.style.setProperty('--category-color',c.color);
      b.append(el('span','category-dot'),el('span','category-name',c.id==='all'?c.name:c.label),el('span','category-count',n));
      b.addEventListener('click',()=>update({category:c.id,scoreBin:'all'}));list.append(b);
    }
  }
  function renderCards() {
    state.page=Math.min(state.page,Math.max(0,Math.ceil(filtered.length/pageSize)-1));
    const grid=$('paper-grid');grid.replaceChildren();
    for(const p of filtered.slice(state.page*pageSize,(state.page+1)*pageSize)) {
      const card=el('article','paper-card');card.style.setProperty('--category-color',cats[p.category].color);
      const category=el('div','paper-category',cats[p.category].name);
      if(p.decision!=='include')category.append(el('span','badge badge-warning',decisionLabel(p.decision)));
      category.append(outcomeBadge(p));
      const heading=el('h3');const btn=el('button','paper-title',p.title.replace(/\$\\pi\$/g,'π'));btn.type='button';btn.addEventListener('click',()=>openPaper(p.id));heading.append(btn);
      const summary=el('p','paper-summary'+(!p.summary?' empty':''),p.summary||'尚未读取同稿完整摘要；当前分类依据题名，点击查看筛选依据。');
      const footer=el('div','paper-footer'), info=el('div','meta');
      info.append(el('span','badge'+(p.verified?' badge-verified':p.verification==='mirror'?' badge-mirror':''),verificationLabel(p)),el('span','score',p.mean.toFixed(2)),el('span','review-count','/ 4 · '+p.reviewCount+' 评审'));
      footer.append(info,link('OpenReview',p.openreviewUrl));card.append(category,heading,summary,footer);grid.append(card);
    }
    $('empty-state').hidden=filtered.length>0;
    $('page-label').textContent=filtered.length?`${state.page*pageSize+1}–${Math.min((state.page+1)*pageSize,filtered.length)} / ${filtered.length} 篇`:'0 篇';
    $('prev').disabled=state.page===0;$('next').disabled=(state.page+1)*pageSize>=filtered.length;
  }
  function renderFilters() {
    const box=$('active-filters');box.replaceChildren();
    const labels=[];
    if(state.scope!=='all')labels.push(state.scope==='llm'?'LLM 多智能体':'其他多智能体');
    if(state.category!=='all')labels.push(cats[state.category].name);
    if(state.scoreBin!=='all')labels.push('均分 '+scoreLabels[Number(state.scoreBin)]+' 分');
    if(state.verification!=='all')labels.push($('verification').selectedOptions[0].textContent);
    if(state.decision!=='include')labels.push($('decision').selectedOptions[0].textContent);
    if(state.query)labels.push('搜索：'+state.query);
    for(const text of labels)box.append(el('span','badge',text));
  }
  function renderHistogram() {
    const bins=Array(6).fill(0), labels=scoreLabels;
    filtered.forEach(p=>{const i=scoreBinIndex(p.mean);if(i>=0)bins[i]++;});
    const max=Math.max(...bins,1), parent=$('histogram');parent.replaceChildren();
    bins.forEach((n,i)=>{const col=el('div','hist-col');const value=el('span','hist-value',n);const track=el('div','hist-track');const bar=el('div','hist-bar');bar.style.height=(n/max*100)+'%';track.append(bar);col.append(value,track,el('span','hist-label',labels[i]));col.setAttribute('aria-label',`${labels[i]} 分：${n} 篇`);parent.append(col);});
    parent.setAttribute('aria-label','平均评分分布，'+labels.map((l,i)=>`${l}分 ${bins[i]}篇`).join('；'));
    $('score-total').textContent=filtered.length+' 篇';
  }
  function renderMatrix() {
    // Keep all directions visible while a chart selection narrows the paper list.
    const rows=selectRows(true,true);
    const groups=categories.map(c=>({...c,total:0,bins:Array(6).fill(0)}));
    const lookup=Object.fromEntries(groups.map(g=>[g.id,g]));
    for(const p of rows) {
      const group=lookup[p.category];group.total++;
      const i=scoreBinIndex(p.mean);if(i>=0)group.bins[i]++;
    }
    groups.sort((a,b)=>b.total-a.total);
    const maxCell=Math.max(0,...groups.flatMap(g=>g.bins));
    const maxTotal=Math.max(1,...groups.map(g=>g.total));
    const table=$('research-matrix');table.replaceChildren();
    const caption=el('caption','sr-only','13 个研究方向在 6 个平均评分区间内的论文数量；按方向总数降序排列。');
    const head=el('thead'), header=el('tr');
    const first=el('th','heat-direction-heading','研究方向 / 总量');first.setAttribute('scope','col');header.append(first);
    for(const label of scoreLabels){const th=el('th','heat-score-heading',label);th.setAttribute('scope','col');th.append(el('span','heat-unit','分'));header.append(th);}
    head.append(header);const body=el('tbody');
    for(const g of groups) {
      const selected=state.category===g.id;
      const tr=el('tr','heat-row');tr.dataset.category=g.id;tr.dataset.total=String(g.total);tr.setAttribute('data-selected',String(selected));
      const th=el('th');th.setAttribute('scope','row');
      const rowButton=el('button','heat-row-button');rowButton.id='matrix-row-'+g.id;rowButton.type='button';rowButton.dataset.matrixCategory=g.id;
      rowButton.setAttribute('aria-pressed',String(selected));rowButton.setAttribute('aria-label',g.name+'，'+g.total+' 篇，点击筛选该方向');
      const rowText=el('span','heat-row-text');rowText.append(el('span','heat-row-name',g.label),el('span','heat-row-total',g.total));
      const track=el('span','heat-total-track'),bar=el('span','heat-total-bar');bar.style.width=(g.total/maxTotal*100)+'%';track.setAttribute('aria-hidden','true');track.append(bar);
      rowButton.append(rowText,track);rowButton.addEventListener('click',()=>{update({category:g.id,scoreBin:'all'});$(rowButton.id)?.focus({preventScroll:true});});th.append(rowButton);tr.append(th);
      g.bins.forEach((n,i)=>{
        const td=el('td');const cell=el('button','heat-cell',n);cell.id='matrix-cell-'+g.id+'-'+i;cell.type='button';cell.disabled=n===0;
        cell.dataset.matrixCategory=g.id;cell.dataset.scoreBin=String(i);cell.dataset.count=String(n);
        cell.setAttribute('aria-pressed',String(selected&&state.scoreBin===String(i)));
        cell.setAttribute('aria-label',g.name+'，平均评分 '+scoreLabels[i]+' 分，'+n+' 篇'+(n?'，点击筛选论文':''));
        const intensity=maxCell?n/maxCell:0;
        const start=[19,30,48],end=[101,224,230];
        const rgb=start.map((v,j)=>Math.round(v+(end[j]-v)*intensity));
        cell.style.backgroundColor='rgb('+rgb.join(',')+')';cell.style.color=intensity>.5?'#02070a':'#ffffff';
        cell.addEventListener('click',()=>{update({category:g.id,scoreBin:String(i)});$(cell.id)?.focus({preventScroll:true});});td.append(cell);tr.append(td);
      });
      body.append(tr);
    }
    table.append(caption,head,body);
    $('matrix-count').textContent=outcomeLabels[state.acceptance]+' '+rows.length+' 篇 · 13 个方向';
    $('matrix-max').textContent=maxCell+' 篇';
    const selection=[];
    if(state.category!=='all')selection.push(cats[state.category].name);
    if(state.scoreBin!=='all')selection.push('均分 '+scoreLabels[Number(state.scoreBin)]+' 分');
    $('matrix-selection').textContent=selection.length?'已选：'+selection.join(' · ')+' · 清单 '+filtered.length+' 篇':'未选择图表筛选 · 可点击任意方向或有论文的格子';
    $('clear-chart').disabled=!selection.length;
  }

  function openPaper(id) {
    const p=byId.get(id);if(!p)return;lastFocus=document.activeElement;
    const box=$('dialog-content');box.replaceChildren();
    const category=el('div','paper-category',cats[p.category].name);category.append(outcomeBadge(p));box.append(category);
    const title=el('h2','detail-title',p.title.replace(/\$\\pi\$/g,'π'));title.id='detail-title';box.append(title);
    const metadata=el('div','detail-meta');metadata.append(el('span','badge'+(p.verified?' badge-verified':''),verificationLabel(p)),el('span','badge',decisionLabel(p.decision)),el('span','score','12 月 2 日均分 '+p.mean.toFixed(2)+' / 4'),el('span','',p.reviewCount+' 位审稿人'),el('span','','投稿 #'+p.number));box.append(metadata);
    box.append(el('p','match-summary',isAccepted(p)?'录用名单核对通过 · OpenReview ID '+p.id:'未录用 · 本次录用名单未收录 OpenReview ID '+p.id+'，未区分拒稿和撤稿。'));
    const heading=el('h3','',p.abstractRead?'摘要要点':'当前核验依据');box.append(heading,el('p','abstract-text',p.summary||p.reason));
    if(p.abstract){box.append(el('h3','','英文概述（非原文转载）'),el('p','abstract-text english',p.abstract));}
    const evidence=el('div','evidence-note');evidence.append(el('strong','',p.verified?'核验依据':p.verification==='mirror'?'摘要来源 · 原站待复核':'仍需核对'));
    evidence.append(el('p','',p.evidence||p.auditNote||'尚未读取到同稿完整主源摘要。当前相关性与研究方向只依据题名筛选。'));
    if(p.verification==='primary')evidence.append(el('p','','已核对同题的其他公开主源摘要；该来源版本可能与本次 ICLR 投稿不同。'));
    if(p.verification==='mirror')evidence.append(el('p','','已读取按相同 OpenReview 投稿 ID 匹配的完整存档或转载摘要。尚未在原站复核，分类依据此摘要暂定；存档可能早于当前投稿版本。'));
    if(p.verification==='partial')evidence.append(el('p','','已读存档摘要的现有内容，但结尾截断；未计入完整摘要已读，相关性暂定。'));
    if(p.verification==='conflict')evidence.append(el('p','','同 ID 存档内容与清单题名冲突，尚不能确认改稿或映射问题。未采用冲突正文确认本稿分类，未计入完整摘要已读。'));
    if(p.sourceTitle&&p.sourceTitle!==p.title)evidence.append(el('p','','来源版本题名：'+p.sourceTitle));
    if(p.sourceSnapshot)evidence.append(el('p','','来源快照：'+p.sourceSnapshot));
    if(p.category!==p.originalCategory)evidence.append(el('p','','分类修正：'+cats[p.originalCategory].name+' → '+cats[p.category].name));
    box.append(evidence);
    const actions=el('div','detail-actions');actions.append(link('打开 OpenReview',p.openreviewUrl,'button button-primary'),link('阅读论文 PDF','https://openreview.net/pdf?id='+encodeURIComponent(p.id),'button'));
    if(p.sourceUrl!==p.openreviewUrl)actions.append(link('核验来源',p.sourceUrl,'button'));
    box.append(actions);$('paper-dialog').showModal();
  }
  $('dialog-close').addEventListener('click',()=>$('paper-dialog').close());
  $('paper-dialog').addEventListener('click',event=>{if(event.target===$('paper-dialog')){const b=event.target.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)event.target.close();}});
  $('paper-dialog').addEventListener('close',()=>{if(lastFocus?.isConnected)lastFocus.focus();});

  function render() {
    filtered=sortRows(selectRows());
    $('result-count').textContent=filtered.length+' 篇';
    renderOutcomes();renderCategories();renderFilters();renderCards();renderHistogram();renderMatrix();
  }
  function reset(){state={...defaults};sync();render();}
  $('reset').addEventListener('click',reset);$('empty-reset').addEventListener('click',reset);
  $('clear-chart').addEventListener('click',()=>update({category:'all',scoreBin:'all'}));
  document.querySelectorAll('[data-scope]').forEach(b=>b.addEventListener('click',()=>update({scope:b.dataset.scope,category:'all',scoreBin:'all'})));
  for(const id of ['decision','verification','sort'])$(id).addEventListener('change',()=>update({[id]:$(id).value}));
  $('query').addEventListener('input',()=>update({query:$('query').value}));
  $('prev').addEventListener('click',()=>{state.page--;renderCards();$('paper-heading').scrollIntoView({behavior:reducedMotion?'instant':'smooth',block:'start'});});
  $('next').addEventListener('click',()=>{state.page++;renderCards();$('paper-heading').scrollIntoView({behavior:reducedMotion?'instant':'smooth',block:'start'});});
  $('export').addEventListener('click',()=>{
    const cell=value=>'"'+String(value??'').replace(/^(\s*[=+@\-])/,'\'$1').replace(/"/g,'""')+'"';
    const rows=[['标题','研究方向','录用结果','平均评分（2026-12-02）','评审数','MAS 相关性','核验状态','中文要点','OpenReview','核验来源'],...filtered.map(p=>[p.title,cats[p.category].name,outcomeLabels[p.acceptance],p.mean,p.reviewCount,decisionLabel(p.decision),verificationLabel(p),p.summary,p.openreviewUrl,p.sourceUrl])];
    const blob=new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='ICLR2027-MultiAgent-'+filtered.length+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  $('download-data').addEventListener('click',event=>{
    event.preventDefault();const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='ICLR2027-MultiAgent-Catalog.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  setupOutcomes('side-outcomes');setupOutcomes('list-outcomes');
  const primary=papers.filter(p=>p.decision==='include');
  const nAccepted=primary.filter(isAccepted).length;
  $('stat-included').textContent=primary.length.toLocaleString('en-US');
  $('stat-yes').textContent=nAccepted;
  $('stat-no').textContent=primary.length-nAccepted;
  $('stat-rate').textContent=rate(nAccepted,primary.length);
  $('ratio-fill').style.width=rate(nAccepted,primary.length);
  $('stat-candidates').textContent='目前纳入主清单 '+primary.length.toLocaleString('en-US')+' 篇，另有 '+meta.borderline+' 篇范围待确认，'+meta.excluded+' 篇经核对后排除。';
  $('match-note').textContent='2026 年 12 月 29 日，按 OpenReview 投稿 ID 对照 '+meta.acceptance.rosterSize.toLocaleString('en-US')+' 篇录用论文，并核对编号和标题。'+meta.acceptance.definition+' 首页录用率只统计 MAS 主清单。清单旁的录用率按当前相关性、方向、分数、摘要来源和搜索条件计算，切换录用结果时分母不变。';
  $('stat-llm').textContent=papers.filter(p=>p.decision==='include'&&p.scope==='llm').length.toLocaleString();
  $('stat-verified').textContent=meta.verified;$('stat-sources').textContent=meta.openreview+' 原投稿 · '+meta.primary+' 其他主源';$('stat-changes').textContent=meta.changes;
  $('stat-read').textContent=meta.abstractRead;$('stat-read-detail').textContent=meta.mirror+' 篇来自存档 / 转载 · '+meta.conflicts+' 篇内容冲突 · '+meta.partial+' 篇截断';
  $('audit-label').textContent='完整摘要覆盖率 '+rate(meta.abstractRead,meta.allCandidates);
  $('audit-bar').style.width=(meta.verified/meta.allCandidates*100)+'%';
  $('audit-mirror-bar').style.width=(meta.mirror/meta.allCandidates*100)+'%';
  for(const c of meta.categoryChanges){const li=el('li');li.append(outcomeBadge(byId.get(c.id)),link(c.title,'https://openreview.net/forum?id='+c.id),el('p','',`${cats[c.before].label} → ${cats[c.after].label} · ${decisionLabel(c.afterDecision)}${c.verification==='mirror'?' · 据存档 / 转载摘要暂定':''}`));$('changes-list').append(li);}
  if(!meta.categoryChanges.length)$('changes-list').append(el('li','','暂无分类修正。'));
  const queryId=new URLSearchParams(location.search).get('paper');
  if(window.matchMedia('(max-width: 800px)').matches)document.querySelector('.category-disclosure').open=false;
  sync();render();if(queryId&&byId.has(queryId))openPaper(queryId);
})();
