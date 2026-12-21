import React, {useEffect, useState} from 'react'
import {createRoot} from 'react-dom/client'
import GradientText from './components/GradientText.jsx'
import SpotlightCard from './components/SpotlightCard.jsx'
import './style.css'

const repo = 'https://github.com/devhemanthac-commits/opticrowd'
const demo = 'https://youtu.be/4yxk3jGGZOI?si=kNQrZxbj7gtnau8p'
const release = repo + '/releases/latest'
const download = (app) => release + '/download/OptiCrowd-' + app + '-release.apk'
const cx = 12, cy = 8
const pixels = Array.from({length:cx*cy},(_,i)=>({x:i%cx,y:Math.floor(i/cx)}))

function Stage(){
  const [mode,setMode] = useState('wave')
  const [playing,setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = event => { if(event.matches) setPlaying(false) }
    query.addEventListener('change',update)
    return () => query.removeEventListener('change',update)
  },[])
  return <section className="stage" aria-labelledby="stage-title">
    <div className="console-top"><span id="stage-title"><i/> Crowd simulator</span><span>PREVIEW / 01</span></div>
    <div className="board" data-mode={mode} data-playing={playing} aria-hidden="true">
      {pixels.map(({x,y},i)=>{
        const d = Math.hypot(x-(cx-1)/2,y-(cy-1)/2)
        const delay = mode==='wave'? x*.15+y*.075 : d*.3
        return <span key={i} style={{'--delay': (-delay).toFixed(2)+'s','--hue':mode==='wave'? 154+x*5+y*2:251+d*7,'--still': .36+Math.max(0,.42-Math.abs((mode==='wave'? x/1.45+y/7:d)-3.2)*.08)}}/>
      })}
    </div>
    <div className="console-bottom">
      <div className="control-set" aria-label="Preview pattern">
        <button type="button" aria-pressed={mode==='wave'} onClick={()=>setMode('wave')}>Wave</button>
        <button type="button" aria-pressed={mode==='ripple'} onClick={()=>setMode('ripple')}>Ripple</button>
      </div>
      <button type="button" className="pause" onClick={()=>setPlaying(!playing)}>{playing?'Pause':'Play'}</button>
    </div>
    <p className="console-note">Simulation only. Each square represents a phone.</p>
  </section>
}

function App(){
  const mechanics=[
    ['01 / JOIN','Scan a code','The organiser creates an event. Attendees scan its QR code or enter a join code.'],
    ['02 / MAP','Place the screens','Each attendee can display a marker. The optical scanner helps map screens to positions.'],
    ['03 / PLAY','Send a cue','The organiser sends a lighting cue. Phones render their own colours instead of streaming video.'],
  ]
  return <>
    <a className="skip" href="#content">Skip to content</a>
    <header className="top shell">
      <a className="brand" href="./"><img alt="" src={import.meta.env.BASE_URL+'mark.svg'} width="36" height="36"/>OptiCrowd<span> / TEAM ACE</span></a>
      <nav aria-label="Main"><a className="nav-link" href="#how">How it works</a><a className="nav-link" href="#downloads">Downloads</a><a className="nav-github" href={repo}>GitHub <span aria-hidden="true">↗</span></a></nav>
    </header>
    <main id="content">
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow"><span></span> OPEN SOURCE · AWS WINTER HACKS</p>
          <h1>Every phone.<br/><GradientText colors={['#c6ff83','#64edda','#aeb9ff','#c6ff83']} animationSpeed={8} className="hero-gradient">One crowd.</GradientText></h1>
          <p className="lede">Turn the screens your audience already carries into a coordinated light show. No dedicated LED wristbands.</p>
          <div className="hero-actions"><a className="button primary" href={demo}><span aria-hidden="true">▶</span> Watch the demo</a><a className="button secondary" href="#downloads">Get the Android apps <span aria-hidden="true">↓</span></a></div>
          <p className="footnote">Built by Team ACE · MIT licensed</p>
          <a href="https://www.producthunt.com/products/opticrowd?embed=true&amp;utm_source=badge-featured&amp;utm_medium=badge&amp;utm_campaign=badge-opticrowd" target="_blank" rel="noopener noreferrer" style={{display:"inline-block",maxWidth:"100%",marginTop:"16px"}}><img alt="OptiCrowd - Turn every smartphone into a synchronized crowd pixel. | Product Hunt" width="250" height="54" style={{display:"block",maxWidth:"100%",height:"auto"}} src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1373804&amp;theme=light&amp;t=1797819901998"/></a>
        </div>
        <Stage/>
      </section>
      <section className="band">
        <div className="shell band-inner"><span><b>01</b> Join by QR</span><span><b>02</b> Optical mapping</span><span><b>03</b> On-device rendering</span></div>
      </section>
      <section className="shell block" id="how" aria-labelledby="how-title">
        <p className="eyebrow">01 / HOW IT WORKS</p><h2 id="how-title">From QR code to standing ovation.</h2>
        <p className="subhead">A camera helps map devices. Each screen computes its own colour from a shared cue.</p>
        <div className="feature-grid">{mechanics.map(([number,title,body])=><SpotlightCard key={number} className="feature" spotlightColor="rgba(174, 255, 132, .16)"><div className="feature-tag">{number}</div><h3>{title}</h3><p>{body}</p></SpotlightCard>)}</div>
      </section>
      <section className="shell block downloads" id="downloads" aria-labelledby="downloads-title">
        <div><p className="eyebrow">02 / TRY OPTICROWD</p><h2 id="downloads-title">Set up a small show.</h2><p className="subhead">Get both Android apps and follow the quickstart. Use a few phones to see how they sync in your space.</p><a className="text-link" href={repo+'/blob/main/docs/SHOW-QUICKSTART.md'}>Read the show quickstart ↗</a></div>
        <div className="download-list">
          <a className="download-card" href={download('User')}><span><b>Attendee app</b><small>Join a show and become a pixel.</small></span><span className="apk">APK ↓</span></a>
          <a className="download-card" href={download('Organizer')}><span><b>Organiser app</b><small>Create, map and run a show.</small></span><span className="apk">APK ↓</span></a>
          <a className="text-link" href={release}>See all releases ↗</a>
        </div>
      </section>
      <section className="shell block proof" aria-labelledby="proof-title"><p className="eyebrow">03 / WHAT’S IN THE DEMO</p><h2 id="proof-title">Real phone. Simulated crowd.</h2><p className="subhead">The demo shows the organiser and attendee flow, a phone changing colour, and simulated crowd patterns. It isn’t a stadium-scale benchmark.</p><a className="text-link" href={repo+'/blob/main/docs/OPTICROWD_MAIN.md'}>Explore the architecture ↗</a></section>
    </main>
    <footer className="shell footer"><a className="brand" href="./"><img alt="" src={import.meta.env.BASE_URL+'mark.svg'} width="30" height="30"/>OptiCrowd</a><p>Built by Team ACE · <a href="https://reactbits.dev/">React Bits</a></p><a className="text-link" href={repo}>Star or contribute on GitHub ↗</a></footer>
  </>
}

createRoot(document.getElementById('root')).render(<App/>)
