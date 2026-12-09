import {useEffect, useState} from 'react';
import './showcase.css';

const repo = 'https://github.com/rishab-77/vendi';
const evidence = 'https://github.com/rishab-77/vendi-test-app/pull/1';
const original = 'Explore the mountains';
const suggested = 'Find your next escape';
const faq = '<details>\n  <summary>When should I visit?</summary>\n  <p>Try September for quieter trails and cool mornings.</p>\n</details>';
const escapeHtml = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function Landscape({title,feature}:{title:string;feature:boolean}) {
  return <div className="vista">
    <div className="sky">
      <div className="atlas">◭ &nbsp; Alpine Journal <span>FIELD GUIDE &nbsp; / &nbsp; 01</span></div>
      <div className="sun"/><div className="ridge far"/><div className="ridge mid"/><div className="ridge near"/>
      <div className="caption"><small>THE DOLOMITES &nbsp; · &nbsp; ITALY</small><h2>{title}</h2><p>Walking routes, mountain huts and quiet places to stay.</p></div>
    </div>
    {feature && <div className="faq" dangerouslySetInnerHTML={{__html:faq}}/>}
      <div className="facts"><span>Region<b>South Tyrol</b></span><span>Best season<b>June – October</b></span><span>Elevation<b>2,450 m</b></span></div>
  </div>;
}

function Landing(){
  return <>
    <section className="intro">
      <div><small className="overline">COLLABORATIVE WEB EDITING</small>
      <h1>Make the change.<br/><em>Review the code.</em></h1>
      <p>Give teammates a way to edit a website in plain English. Developers see the exact changes and decide what reaches main.</p>
      <div className="buttons"><a className="primary" href="#demo">Try the demo →</a><a href={evidence}>See a real pull request ↗</a></div>
      <small>No sign-in required. Try both sides of the review.</small></div>
      <div className="product"><div className="chrome"><i/> <i/> <i/> <span>Alpine Journal &nbsp; / &nbsp; Preview</span></div>
      <Landscape title={suggested} feature={false}/>
      <div className="floating"><small>index.html &nbsp; · &nbsp; Proposed edit</small><code className="minus">− {original}</code><code className="plus">+ {suggested}</code></div></div>
    </section>
    <section id="how" className="how"><small className="overline">HOW VENDI WORKS</small><h2>One change, two perspectives</h2>
    <div className="steps">
      <article><b>01 / Edit</b><h3>Describe the change</h3><p>Vendi handles simple text edits locally. For larger features, Gemini can inspect and edit permitted project files.</p></article>
      <article><b>02 / Preview</b><h3>Check the result</h3><p>The full workspace runs a separate checkout in an E2B sandbox. Vendi checks changed paths against project rules and runs configured tests.</p></article>
      <article><b>03 / Review</b><h3>Decide what ships</h3><p>A developer can inspect the GitHub diff and request changes. Vendi checks approval and the configured SonarQube workflow before merging.</p></article>
    </div><a href={repo}>Explore the implementation on GitHub ↗</a></section>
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
  const [stage,setStage]=useState<'edit'|'review'|'approved'|'changes'>('edit');
  const [feedback,setFeedback]=useState('');
  const changed=title!==original;
  const reviewing=stage==='review'||stage==='approved';
  const lines=[
    ...(changed?['- <h2>'+original+'</h2>','+ <h2>'+escapeHtml(title)+'</h2>']:[]),
    ...(feature?faq.split('\n').map(line=>'+ '+line):[])
  ];
  const quality=import.meta.env?.VITE_SONAR_RESULT_URL;
  return <section className="demo">
    <div className="demoHead"><div><small className="overline">INTERACTIVE DEMO &nbsp; / &nbsp; ALPINE JOURNAL</small>
    <h1>{reviewing?'Developer review':'Edit the homepage'}</h1></div><button onClick={()=>location.reload()}>Reset demo</button></div>
    <p className="explain">Changes stay in this browser tab. Review actions are simulated and never write to GitHub.</p>
    <div className="demoGrid">
      <section className="controls" aria-label="Change workflow">
      {reviewing?<><small className="overline">SAMPLE PULL REQUEST</small><h2>Update the travel guide</h2>
      <p>Compare the preview and inspect the proposed changes below.</p>
      <div className="diff"><b>index.html</b>{lines.map((line,i)=><code key={i} className={line.startsWith('+')?'plus':'minus'}>{line}</code>)}</div>
      <p>Files changed: 1 · Allowed path: index.html</p>
      <p>The demo skips live SonarQube scans. {quality&&/^https:\/\//.test(quality)&&<a href={quality}>View a recorded result ↗</a>}</p>
      {stage==='approved'?<div role="status" className="success"><strong>Sample review approved</strong><p>In the full workspace, merging also requires a passing quality check.</p><a href={evidence}>Inspect a real GitHub PR ↗</a></div>:
      <><label htmlFor="feedback">Developer feedback</label><textarea id="feedback" value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="Suggest a revision…"/>
      <div className="buttons"><button className="primary" onClick={()=>setStage('approved')}>Approve sample</button><button disabled={!feedback.trim()} onClick={()=>setStage('changes')}>Request changes</button></div></>}
      <button onClick={()=>setStage('edit')}>← Return to editing</button></>:
      <><small className="overline">CONTRIBUTOR</small><h2>Try a headline edit</h2>
      {stage==='changes'&&<p className="feedback">Developer feedback — {feedback}</p>}
      <form onSubmit={e=>{e.preventDefault();if(nextTitle){setTitle(nextTitle);setBefore(false)}}}>
      <label htmlFor="headline">Headline or “Set the heading to …”</label>
      <input id="headline" required maxLength={110} value={draft} onChange={e=>setDraft(e.target.value)}/>
      <button className="primary" disabled={!nextTitle||nextTitle===title}>Apply to preview</button></form>
      <hr/><small className="overline">SAVED FEATURE EXAMPLE</small><h3>“Add an expandable travel FAQ.”</h3>
      <p>Replay a prepared example of a feature request. No live AI call is needed.</p>
      <button aria-pressed={feature} onClick={()=>{setFeature(!feature);setBefore(false)}}>{feature?'Remove FAQ':'Show saved FAQ'}</button>
      <button className="jumpPreview" onClick={()=>document.getElementById('sample-preview')?.scrollIntoView()}>View preview ↓</button><hr/><button className="primary" disabled={!lines.length||nextTitle!==title} onClick={()=>{setBefore(false);setStage('review')}}>Send for sample review →</button>
      <p role="status">{nextTitle!==title?'Apply your headline to include it in the review.':lines.length?'Ready to inspect as a developer.':'Apply an edit or load the saved FAQ to continue.'}</p></>}
      </section>
      <section className="preview" id="sample-preview"><div className="switch"><strong>Page preview</strong><div>{['Before','After'].map((label,i)=><button key={label} aria-pressed={before===(i===0)} onClick={()=>setBefore(i===0)}>{label}</button>)}</div></div>
      <Landscape key={String(before)} title={before?original:title} feature={!before&&feature}/>
      {feature&&!before&&<p>Open the question below the landscape to test the interaction.</p>}</section>
    </div>
  </section>;
}

export function Showcase({local=false}:{local?:boolean}){
  const [page,setPage]=useState(location.hash);
  useEffect(()=>{
    const navigate=()=>{
      if(local&&['#login','#projects','#session','#reviews','#settings'].includes(location.hash)){location.reload();return}
      setPage(location.hash);
      if(location.hash==='#how')requestAnimationFrame(()=>document.getElementById('how')?.scrollIntoView());
      else window.scrollTo(0,0);
    };
    window.addEventListener('hashchange',navigate);
    return ()=>window.removeEventListener('hashchange',navigate);
  },[local]);
  return <div className="showcase"><header><a className="logo" href="#"><img src="/vendi.svg" alt="" width="34" height="34"/>Vendi</a>
    <nav><a href="#how">How it works</a><a href={repo}>GitHub ↗</a>{local&&<a href="#login">Workspace</a>}<a className="primary" href="#demo">Try demo →</a></nav></header>
    <main>{page==='#demo'?<Demo/>:<Landing/>}</main>
    <footer><span>Built by Rishab Bansal</span><a href={repo}>Source code ↗</a></footer></div>;
}
