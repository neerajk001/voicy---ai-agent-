'use client';

import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import { useEffect, useRef, useState } from 'react';

import './landing.css';

const paths = {
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v4m-4 0h8',
  calendar: 'M3 6h18v15H3z M3 10h18 M7 3v5m10-5v5',
  chat: 'M4 4h16v13H9l-5 4z',
  layers: 'm2 8 10-5 10 5-10 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  home: 'm2 11 10-9 10 9 M5 10v11h5v-7h4v7h5V10',
  settings: 'M4 6h16 M4 12h16 M4 18h16 M8 3v6m8 0v6m-8 0v6',
  leaf: 'M4 19Q1 4 21 3q0 18-15 15 M3 22 17 8',
  play: 'm6 3 14 9-14 9z',
  link: 'm9 15 6-6 M9 9l3-3q6-6 9 0 1 3-4 7 M15 15l-4 4q-5 5-8 0-2-3 4-8',
  scissors:
    'M3 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M15 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M8 15 20 2 M16 15 4 2',
  camera: 'M2 7h5l2-3h6l2 3h5v14H2z M8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  cap: 'm1 9 11-6 11 6-11 6z M5 12v5l7 4 7-4v-5m3-2v8',
  lock: 'M4 11h16v11H4z M7 11V7a5 5 0 0 1 10 0v4',
  send: 'm2 3 20 9-20 9 4-9z M6 12h13',
};
type SymbolName = keyof typeof paths;
function Icon({ name }: { name: SymbolName }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Badge({ name }: { name: SymbolName }) {
  return (
    <span className="badge">
      <Icon name={name} />
    </span>
  );
}
function Wave() {
  return (
    <div className="wave" aria-hidden="true">
      {[
        13, 23, 38, 57, 43, 31, 39, 22, 34, 40, 57, 83, 72, 65, 47, 32, 19, 31, 39, 54, 40, 25, 15,
      ].map((height, i) => (
        <i key={i} style={{ height: height + '%', background: i < 11 ? '#e4fb51' : '#ca9aff' }} />
      ))}
    </div>
  );
}
function Create() {
  return (
    <Link className="create" href="/agents/new">
      Create an agent
    </Link>
  );
}
function Nav() {
  return (
    <nav>
      <a href="#features">Features</a>
      <a href="#uses">Use cases</a>
      <a href="#faq">FAQ</a>
      <Link href="/sign-in">Sign in</Link>
    </nav>
  );
}
const questions = [
  ['What are your hours?', 'Fern Studio is open Monday through Friday, 9 AM to 5 PM.'],
  ['What services do you offer?', 'Portraits, headshots, and creative photography sessions.'],
  ['Where are you located?', 'Our example studio is on Fern Lane.'],
];
function Demo() {
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const demoRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!demoRef.current || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(([entry]) =>
      setInView(entry?.isIntersecting ?? false),
    );
    observer.observe(demoRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      className={'console loop-demo' + (paused || !inView ? ' loop-paused' : '')}
      id="demo"
      ref={demoRef}
      aria-label="Sample booking walkthrough"
      tabIndex={-1}
    >
      <aside aria-hidden="true">
        <div className="lights">
          <span />
          <span />
          <span />
        </div>
        <strong>
          <BrandMark /> Voicy
        </strong>
        {['Agent', 'Knowledge', 'Bookings', 'Conversations', 'Settings'].map((name, index) => (
          <div className="sideitem" key={name}>
            <Icon name={(['home', 'layers', 'calendar', 'chat', 'settings'] as const)[index]!} />
            {name}
          </div>
        ))}
      </aside>
      <div className="desk">
        <div className="bar">
          <span className="screen-title">
            <BrandMark />
            <span>
              <b>Voicy</b>
              <i>Sample booking</i>
            </span>
          </span>
          <button
            className="loop-control"
            type="button"
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? 'Play preview' : 'Pause preview'}
          </button>
        </div>
        <div className="stage" aria-hidden="true">
          <div className="sound">
            <Wave />
            <span className="loop-mic">
              <Icon name="mic" />
            </span>
            <b>Push to talk</b>
          </div>
          <div className="chat">
            <strong>
              <Badge name="leaf" /> Fern Studio
            </strong>
            <small>AI receptionist</small>
            <div className="bubble">Hi! How can I help?</div>
            <div className="bubble visitor loop-question">
              I’m Jamie. Any portrait sessions this Friday?
            </div>
            <div className="bubble loop-answer">I have 2:00–2:30 PM available.</div>
            <div className="receipt loop-receipt">
              <b>
                <Icon name="calendar" /> Portrait session
              </b>
              <small>Jamie · Friday, 2:00–2:30 PM</small>
              <div className="loop-confirm">
                <span className="loop-offer-label">Confirm booking</span>
                <span className="loop-success-label">✓ Booking confirmed</span>
                <svg
                  className="loop-cursor"
                  viewBox="0 0 24 28"
                  fill="white"
                  stroke="#18141e"
                  strokeWidth="1.5"
                >
                  <path d="M2 2v21l6-5 4 8 4-2-4-8 8-1Z" />
                </svg>
              </div>
            </div>
            <div className="loop-input">
              Type a message…
              <Icon name="send" />
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only">
        In this sample, Jamie asks for a portrait session. The receptionist offers Friday from 2:00
        to 2:30 PM, and Jamie confirms the time.
      </p>
    </section>
  );
}
const examples = [
  {
    industry: 'Salon',
    name: 'Willow Salon',
    initials: 'WS',
    question: 'Do you offer cuts for curly hair?',
    answer:
      'Yes. Our curl cut includes a consultation, a dry cut, and styling. Would you like to see available times?',
  },
  {
    industry: 'Photography',
    name: 'Fern Studio',
    initials: 'FS',
    question: 'What should I bring for a headshot?',
    answer:
      'Bring two tops you feel good in. We’ll try both against the studio backdrop so you can choose your favorite look.',
  },
  {
    industry: 'Tutoring',
    name: 'Maple Tutoring',
    initials: 'MT',
    question: 'Can we start with just one algebra lesson?',
    answer:
      'Of course. The first lesson is 30 minutes. Bring a recent assignment and we’ll work through the tricky parts together.',
  },
] as const;

function UseCases() {
  const [example, setExample] = useState<(typeof examples)[number]>(examples[0]);
  return (
    <section id="uses" className="case-study" aria-labelledby="cases-heading" tabIndex={-1}>
      <div className="case-intro">
        <h2 id="cases-heading">What would your customers ask?</h2>
        <p>Choose a business to explore a sample conversation.</p>
        <div className="case-options" role="group" aria-label="Example business">
          {examples.map((item) => (
            <button
              key={item.industry}
              type="button"
              aria-pressed={example === item}
              onClick={() => setExample(item)}
            >
              {item.industry}
            </button>
          ))}
        </div>
      </div>
      <div className="case-exchange" aria-live="polite" aria-atomic="true">
        <div className="case-business">
          <span aria-hidden="true">{example.initials}</span>
          <strong>{example.name}</strong>
        </div>
        <p className="case-question">
          <span className="sr-only">Customer asks </span>
          {example.question}
        </p>
        <p className="case-answer">
          <span className="sr-only">Receptionist replies </span>
          {example.answer}
        </p>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <>
      <main className="landing">
        <header className="top">
          <a className="brand" href="#">
            <BrandMark />
            Voicy
          </a>
          <Nav />
          <Create />
        </header>
        <section className="hero">
          <h1>
            Your business,
            <br />
            always ready to <Badge name="mic" /> <em>talk.</em>
          </h1>
          <p>
            An AI receptionist for salons, studios, and other service businesses. Customers can ask
            questions or book an appointment by voice or text from one link.
          </p>
          <div>
            <Create />
            <a className="secondary" href="#demo">
              Watch a booking
            </a>
          </div>
        </section>
        <Demo />
        <section id="features">
          <h2>Create. Test. Publish.</h2>
          <div className="steps">
            {(['Create', 'Test', 'Publish'] as const).map((s, i) => (
              <article key={s}>
                <div className={i === 1 ? 'mini mini-playground' : 'mini'}>
                  <b>
                    <Icon name={(['home', 'play', 'link'] as const)[i]!} />
                    {['Business details', 'Playground (private)', 'Published'][i]}
                  </b>
                  {i === 0 ? (
                    <>
                      <small>Business name</small>
                      <label>Fern Studio</label>
                      <small>What do you do?</small>
                      <label>
                        A creative studio for photography sessions, portraits, and more.
                      </label>
                    </>
                  ) : i === 1 ? (
                    <>
                      <Wave />
                      <a
                        className="playground-mic"
                        href="#demo"
                        aria-label="Preview the voice playground"
                      >
                        <Badge name="mic" />
                      </a>
                      <small>Push to talk</small>
                    </>
                  ) : (
                    <>
                      <label>/talk/fern-studio</label>
                      <label className="live">✓　Your agent is live.</label>
                    </>
                  )}
                </div>
                <h3>{s}</h3>
                <p>
                  {
                    [
                      'Add your hours, services, common questions, and the times customers can book.',
                      'Try a conversation and a sample booking in your private playground.',
                      'Share the link on your website, in your bio, or in a message.',
                    ][i]
                  }
                </p>
              </article>
            ))}
          </div>
          <h2>One link. A warm welcome.</h2>
          <div className="flow">
            <div>
              <b>Your website</b>
              <b>Your bio</b>
            </div>
            <span>→</span>
            <Badge name="mic" />
            <span>→</span>
            <div>
              <b>Answers questions</b>
              <b>Takes appointments</b>
            </div>
          </div>
          <div className="cards">
            <article>
              <Badge name="chat" />
              <h3>FAQs</h3>
              <p>Give clear, helpful answers about your business.</p>
              {questions.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  {a}
                </details>
              ))}
            </article>
            <article>
              <Badge name="calendar" />
              <h3>30-minute slots</h3>
              <p>Offer clear, simple appointment times.</p>
              <div className="slots">
                {['1:00 – 1:30', '1:30 – 2:00', '2:00 – 2:30', '2:30 – 3:00'].map((t) => (
                  <b key={t}>{t} PM</b>
                ))}
              </div>
            </article>
            <article>
              <Badge name="chat" />
              <h3>Conversation history</h3>
              <p>Review past conversations and bookings at a glance.</p>
              {['Booking: Fri 2:00 – 2:30 PM', 'Question about services', 'Studio hours'].map(
                (t) => (
                  <label key={t}>{t}</label>
                ),
              )}
            </article>
          </div>
          <div className="strip">
            <Badge name="mic" />
            <div>
              <h3>Voice or text</h3>Customers can speak or type in their browser.
            </div>
            <a className="secondary" href="#uses">
              Explore sample answers
            </a>
          </div>
        </section>
        <UseCases />
        <div className="strip privacy">
          <Link href="/privacy">
            <Icon name="lock" /> Privacy by design.
          </Link>
          {[
            'AI transcription consent',
            'No raw audio storage',
            '30-day transcript retention by default',
          ].map((t) => (
            <b key={t}>✓　{t}</b>
          ))}
        </div>
        <section id="faq">
          <h2>Frequently asked questions.</h2>
          <details open>
            <summary>Do customers need an account?</summary>Customers open your link and can speak
            or type in their browser after consenting to the AI session.
          </details>
          <details open>
            <summary>How are bookings confirmed?</summary>Voicy offers a time from the availability
            you set. The customer reviews it, provides contact details, and selects Confirm booking.
          </details>
        </section>
        <section className="end">
          <h2>Give your business a voice.</h2>
          <Create />
        </section>
      </main>
      <footer className="voicy-footer">
        <div className="voicy-footer-row">
          <p>© {new Date().getFullYear()} Voicy. All rights reserved.</p>
          <div className="voicy-socials" aria-hidden="true">
            <span>
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-5-7.5L5.3 22H2.1l8.4-9.6L2.8 2h6.5l4.5 6.7L18.9 2ZM17.8 20h2L8.2 3.9H6.1L17.8 20Z" />
              </svg>
            </span>
            <span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4.2" />
                <circle cx="17.5" cy="6.7" r="1" fill="currentColor" stroke="none" />
              </svg>
            </span>
          </div>
        </div>
        <div className="voicy-wordmark" aria-hidden="true">
          voicy
        </div>
      </footer>
    </>
  );
}
