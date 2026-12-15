import {useEffect, useState} from 'react';
import './showcase.css';

const repo = 'https://github.com/rishab-77/vendi';
const evidence = 'https://github.com/rishab-77/vendi-test-app/pull/4';
const original = 'Explore the mountains';
const suggested = 'Find your next escape';
const faq = '<details>\n  <summary>When should I visit?</summary>\n  <p>Try September for quieter trails and cool mornings.</p>\n</details>';
const escapeHtml = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function Landscape({title,feature}:{title:string;feature:boolean}) {
  return <div className="vista">
    <div className="sky">
      <div className="atlas">◭ &nbsp; Alpine Journal <span>FIELD GUIDE &nbsp; / &nbsp; 01</span></div>

      <div className="caption"><small>THE DOLOMITES &nbsp; · &nbsp; ITALY</small><h2>{title}</h2><p>Walking routes, mountain huts and quiet places to stay.</p></div>
    </div>
    {feature && <div className="faq" dangerouslySetInnerHTML={{__html:faq}}/>}
      <div className="facts"><span>Region<b>South Tyrol</b></span><span>Best season<b>June – October</b></span><span>Elevation<b>2,450 m</b></span></div>
  </div>;
}

function Landing(){
  const [after,compare]=useState(true);
  return <>
    <section className="intro">
      <div><small className="overline"><i className="spark"/> WEBSITE EDITING WITH GITHUB</small>
      <h1>Edit in words.<br/><em>Ship with <br/>confidence.</em></h1>
      <p>Describe a website change and see it live. Your developer gets a pull request with the exact diff and quality checks.</p>
      <div className="buttons"><a className="primary" href="#demo">Start interactive demo →</a><a href={evidence}>See a real pull request ↗</a></div>
      <small>No sign-in required. Try both sides of the review.</small></div>
      <div className="product">
      <div className="chrome"><i/><i/><i/><span>alpine-journal / home</span><div>{['Before','After'].map((v,i)=><button key={v} aria-pressed={after===!!i} onClick={()=>compare(!!i)}>{v}</button>)}</div></div>
      <Landscape title={after?suggested:original} feature={false}/>
      <div className="floating"><small>index.html &nbsp; · &nbsp; {after?'Proposed change':'Original version'}</small>
      <code className={after?'minus':''}>{after?'− ':'  '}{original}</code>{after&&<code className="plus">+ {suggested}</code>}</div></div>
    </section>
    <div className="stackLine"><small>INSIDE THE WORKSPACE</small><b>GitHub</b><b>Gemini</b><b>E2B</b><b>SonarQube</b><b>PostgreSQL</b></div>
    <section id="how" className="how"><small className="overline">HOW VENDI WORKS</small><h2>One change, two perspectives</h2>
    <div className="steps">
      <article><b>01 / Edit</b><h3>Describe the change</h3><p>Vendi handles simple text edits locally. For larger features, Gemini can inspect and edit permitted project files.</p></article>
      <article><b>02 / Preview</b><h3>Check the result</h3><p>The full workspace runs a separate checkout in an E2B sandbox. Vendi checks changed paths against project rules and runs configured tests.</p></article>
      <article><b>03 / Review</b><h3>Decide what ships</h3><p>A developer can inspect the GitHub diff and request changes. Vendi checks approval and the configured SonarQube workflow before merging.</p></article>
    </div><div className="proof"><div><small>MERGED · PULL REQUEST #4</small><h3>See a real change reach main</h3><p>Follow the heading edit from the code diff to the review and passing quality check.</p></div><div className="buttons"><a href={evidence}>Inspect pull request ↗</a><a href="https://github.com/rishab-77/vendi-test-app/actions/runs/49290985392">View quality run ↗</a></div></div></section>
  </>;
}

function Demo(){
  const [draft,setDraft]=useState('Set the homepage heading to '+suggested);
  const nextTitle=draft.trim()
    .replace(/^(?:please\s+)?(?:set|change|update) (?:the )?(?:homepage |main )?(?:heading|headline) (?:from .+? )?to\s+/i,'')
    .replace(/^["“](.*)["”]$/,'$1').trim();
  const [title,setTitle]=useState(original);
  const [feature,setFeature]=useState(false);
  const [before,setBefore]=useState(false);
  const [narrow,resize]=useState(false);
  const [stage,setStage]=useState<'merged'|'edit'|'review'|'approved'|'changes'>('edit');
  const [feedback,setFeedback]=useState('');
  const changed=title!==original;
  const reviewing=stage==='review'||stage==='approved'||stage==='merged';
  const lines=[
    ...(changed?['- <h2>'+original+'</h2>','+ <h2>'+escapeHtml(title)+'</h2>']:[]),
    ...(feature?faq.split('\n').map(line=>'+ '+line):[])
  ];
  const quality=import.meta.env?.VITE_SONAR_RESULT_URL;
  return <section className="demo">
    <div className="demoHead"><div><small className="overline">INTERACTIVE DEMO &nbsp; / &nbsp; ALPINE JOURNAL</small>
    <h1>{stage==='merged'?'Change merged':reviewing?'Developer review':'Edit the homepage'}</h1></div><button onClick={()=>location.reload()}>Reset demo</button></div>
    <p className="explain">Changes stay in this browser tab. Review actions are simulated and never write to GitHub.</p>
    <ol className="flow">{['Describe','Preview','Review','Merge'].map((label,i)=>{
      const step=stage==='merged'?4:stage==='approved'?3:reviewing?2:lines.length?1:0;
      return <li key={label} className={step>i?'complete':step===i?'current':''}><b>{step>i?'✓':i+1}</b>{label}</li>
    })}</ol>
    <div className="demoGrid">
      <section className="controls" aria-label="Change workflow">
      {reviewing?<><small className="overline">SAMPLE PULL REQUEST</small><h2>Update the travel guide</h2>
      <p>Compare the preview and inspect the proposed changes below.</p>
      <div className="diff"><b>index.html</b>{lines.map((line,i)=><code key={i} className={line.startsWith('+')?'plus':'minus'}>{line}</code>)}</div>
      <p>Files changed: 1 · Allowed path: index.html</p>
      <p>The demo skips live SonarQube scans. {quality&&/^https:\/\//.test(quality)&&<a href={quality}>View a recorded result ↗</a>}</p>
      {stage==='merged'?<div role="status" className="success"><strong>✓ Sample merged into main</strong><p>The demo is complete. See how a real change was approved and merged.</p><a href={evidence}>Open merged PR #4 ↗</a></div>:stage==='approved'?<div role="status" className="success"><strong>Sample review approved</strong><p>In the full workspace, merging also requires a passing quality check.</p><button className="primary" onClick={()=>setStage('merged')}>Merge sample into main</button></div>:
      <><label htmlFor="feedback">Developer feedback</label><textarea id="feedback" value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="Suggest a revision…"/>
      <div className="buttons"><button className="primary" onClick={()=>setStage('approved')}>Approve sample</button><button disabled={!feedback.trim()} onClick={()=>setStage('changes')}>Request changes</button></div></>}
      {stage!=='merged'&&<button onClick={()=>setStage('edit')}>← Return to editing</button>}</>:
      <><small className="overline">CONTRIBUTOR</small><h2>Try a headline edit</h2>
      {stage==='changes'&&<p className="feedback">Developer feedback — {feedback}</p>}
      <form onSubmit={e=>{e.preventDefault();if(nextTitle){setTitle(nextTitle);setBefore(false)}}}>
      <label htmlFor="headline">Headline or “Set the heading to …”</label>
      <input id="headline" required maxLength={110} value={draft} onChange={e=>setDraft(e.target.value)}/>
      <button className="primary" disabled={!nextTitle||nextTitle===title}>Apply to preview</button></form>
      <hr/><small className="overline">SAVED FEATURE EXAMPLE</small><h3>“Add an expandable travel FAQ.”</h3>
      <p>Replay a prepared example of a feature request. No live AI call is needed.</p>
      <button aria-pressed={feature} onClick={()=>{setFeature(!feature);setBefore(false)}}>{feature?'Remove FAQ':'Show saved FAQ'}</button>
      <button className="jumpPreview" onClick={()=>document.getElementById('sample-preview')?.scrollIntoView()}>View preview ↓</button><hr/><button className="primary" disabled={!lines.length||nextTitle!==title&&!(feature&&title===original&&draft==='Set the homepage heading to '+suggested)} onClick={()=>{setBefore(false);setStage('review')}}>Send for sample review →</button>
      <p role="status">{nextTitle!==title&&!(feature&&title===original&&draft==='Set the homepage heading to '+suggested)?'Apply your headline to include it in the review.':lines.length?'Ready to inspect as a developer.':'Apply an edit or load the saved FAQ to continue.'}</p></>}
      </section>
      <section className="preview" id="sample-preview"><div className="switch"><button aria-pressed={narrow} onClick={()=>resize(!narrow)}>{narrow?'Desktop view':'Mobile view'}</button><div>{['Before','After'].map((label,i)=><button key={label} aria-pressed={before===(i===0)} onClick={()=>setBefore(i===0)}>{label}</button>)}</div></div>
      <div className={narrow?"narrow":""}><Landscape key={String(before)} title={before?original:title} feature={!before&&feature}/></div>
      {feature&&!before&&<p>Open the question below the landscape to test the interaction.</p>}</section>
    </div>
  </section>;
}

export function Showcase({local=false}:{local?:boolean}){
  const [page,setPage]=useState(location.hash);
  useEffect(()=>{
    const navigate=()=>{
      if(local&&['#login','#projects','#session','#activity','#team','#reviews','#settings'].includes(location.hash)){location.reload();return}
      setPage(location.hash);
      if(location.hash==='#how')requestAnimationFrame(()=>document.getElementById('how')?.scrollIntoView());
      else window.scrollTo(0,0);
    };
    window.addEventListener('hashchange',navigate);
    return ()=>window.removeEventListener('hashchange',navigate);
  },[local]);
  return <div className="showcase"><header><a className="logo" href="#"><img src="/vendi.svg" alt="" width="34" height="34"/>Vendi</a>
    <nav><a href="#how">How it works</a><a href={repo}>GitHub ↗</a>{local&&<a href="#login">Workspace</a>}{page==='#demo'?<a className="primary" href={evidence}>Real PR ↗</a>:<a className="primary" href="#demo">Try demo →</a>}</nav></header>
    <main>{page==='#demo'?<Demo/>:<Landing/>}</main>
    <footer><span>Built by Rishab Bansal</span><a href={repo}>Source code ↗</a></footer></div>;
}
