import React, { useEffect, useState } from 'react'; import { BookOpen, Brain, ChartNoAxesColumnIncreasing, Clock3, Flame, GraduationCap, LayoutDashboard, MessageCircle, Search, Sparkles, Target, Trophy, ChevronRight, CheckCircle2 } from 'lucide-react';
import { supabase } from './supabase.js';
const courses = [{ name: 'C Programming', type: 'Programming', level: 'Beginner', progress: 68, next: 'Loops and arrays', lessons: 18, icon: '</>', tone: 'purple' }, { name: 'Web Development', type: 'Development', level: 'Beginner', progress: 42, next: 'CSS Flexbox', lessons: 24, icon: '⌘', tone: 'blue' }, { name: 'Database Management', type: 'Computer Science', level: 'Intermediate', progress: 25, next: 'SQL joins', lessons: 16, icon: '▤', tone: 'orange' }];
const qs = [{ q: 'Which keyword declares an integer variable in C?', a: ['float', 'int', 'char', 'string'], correct: 1, why: 'int is the C data type used for whole numbers.' }, { q: 'Which HTML tag creates a hyperlink?', a: ['<link>', '<a>', '<href>', '<p>'], correct: 1, why: 'The anchor tag <a> creates a hyperlink.' }, { q: 'Which SQL command retrieves records?', a: ['INSERT', 'UPDATE', 'SELECT', 'DELETE'], correct: 2, why: 'SELECT retrieves data from a database.' }];
export default function App() {
    const [page, P] = useState('Overview'), [lang, L] = useState('English'), [search, S] = useState(''), [chat, C] = useState([{ by: 'tutor', msg: "Hi! I'm your LearnTwin study companion. Ask me about C, HTML, CSS, or SQL." }]), [input, I] = useState(''), [qi, Q] = useState(0), [choice, A] = useState(-1), [score, V] = useState(0), [done, D] = useState(false);
    const [sending, setSending] = useState(false), [apiStatus, setApiStatus] = useState('checking');
    const [apiProviders, setApiProviders] = useState([]);
    const [progressStatus, setProgressStatus] = useState('checking');
    const [progressUserId, setProgressUserId] = useState('');
    const [savedProgress, setSavedProgress] = useState({ bestQuizScore: null, attempts: 0 });
    useEffect(() => {
        let active = true;
        fetch('/api/tutor/status')
            .then(async response => {
                if (!response.ok) throw new Error(`AI status check failed (${response.status}).`);
                return response.json();
            })
            .then(status => {
                if (!active) return;
                setApiProviders(Array.isArray(status.providers) ? status.providers : []);
                setApiStatus(status.configured ? 'ready' : 'needs-key');
            })
            .catch(() => { if (active) setApiStatus('offline'); });
        return () => { active = false; };
    }, []);
    useEffect(() => {
        let active = true;
        async function loadProgress() {
            if (!supabase) {
                setProgressStatus('not-configured');
                return;
            }
            try {
                const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
                if (sessionError) throw sessionError;
                let session = sessionData.session;
                if (!session) {
                    const { data, error } = await supabase.auth.signInAnonymously();
                    if (error) throw error;
                    session = data.session;
                }
                if (!session?.user?.id) throw new Error('Supabase did not create an anonymous student session.');
                const { data, error } = await supabase
                    .from('student_progress')
                    .select('best_quiz_score, quiz_attempts')
                    .eq('user_id', session.user.id)
                    .maybeSingle();
                if (error) throw error;
                if (!active) return;
                setProgressUserId(session.user.id);
                if (data) {
                    setSavedProgress({
                        bestQuizScore: data.best_quiz_score,
                        attempts: data.quiz_attempts
                    });
                }
                setProgressStatus('ready');
            } catch {
                if (active) setProgressStatus('error');
            }
        }
        loadProgress();
        return () => { active = false; };
    }, []);
    async function send(e) {
        e.preventDefault();
        const message = input.trim();
        if (!message || sending) return;
        const history = chat.filter(item => item.by === 'you' || item.by === 'tutor').slice(-10)
            .map(item => ({ role: item.by === 'you' ? 'user' : 'model', text: item.msg }));
        C(previous => [...previous, { by: 'you', msg: message }]);
        I('');
        setSending(true);
        try {
            const response = await fetch('/api/tutor', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message, history, language: lang })
            });
            let result;
            try {
                result = await response.json();
            } catch {
                throw new Error('AI server returned an invalid response.');
            }
            if (!response.ok) throw new Error(result.error || `AI request failed (${response.status}).`);
            if (typeof result.reply !== 'string' || !result.reply.trim()) throw new Error('The AI provider returned an empty answer. Please try asking another way.');
            C(previous => [...previous, { by: 'tutor', msg: result.reply.trim() }]);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not reach the AI service.';
            C(previous => [...previous, { by: 'error', msg: `I couldn't answer: ${message}` }]);
        } finally {
            setSending(false);
        }
    }
    async function completeQuiz() {
        D(true);
        if (!supabase || progressStatus === 'not-configured') return;
        if (!progressUserId) {
            setProgressStatus('error');
            return;
        }
        const scorePercent = Math.round(score / qs.length * 100);
        const attempts = savedProgress.attempts + 1;
        const bestQuizScore = Math.max(savedProgress.bestQuizScore || 0, scorePercent);
        setProgressStatus('saving');
        try {
            const { error } = await supabase.from('student_progress').upsert({
                user_id: progressUserId,
                best_quiz_score: bestQuizScore,
                last_quiz_score: scorePercent,
                quiz_attempts: attempts,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });
            if (error) throw error;
            setSavedProgress({ bestQuizScore, attempts });
            setProgressStatus('ready');
        } catch {
            setProgressStatus('error');
        }
    }
    function answer(i) { if (choice !== -1) return; A(i); if (i === qs[qi].correct) V(score + 1) }
    const nav = [['Overview', LayoutDashboard], ['My learning', BookOpen], ['AI tutor', Brain], ['Practice quiz', Target]];
    return <div className="layout"><aside><div className="logo"><GraduationCap /> Learn<span>Twin</span></div><small className="muted">LEARNING SPACE</small>{nav.map(([n, Icon]) => <button key={n} className={page === n ? 'nav active' : 'nav'} onClick={() => P(n)}><Icon size={18} />{n}</button>)}<div className="sidebox"><Sparkles /><b>Keep your streak going!</b><p>A little learning every day adds up.</p><strong>🔥 4 day streak</strong></div><div className="user"><div className="avatar">ST</div><div><b>Student</b><small>Free plan</small></div></div></aside><main><header><b className="mobilelogo">Learn<span>Twin</span></b><span>Learning space / {page}</span><select value={lang} onChange={e => L(e.target.value)}><option>English</option><option>Hindi</option><option>Gujarati</option></select></header>
        {page === 'Overview' && <section><div className="hero"><div><small>✦ YOUR PERSONAL LEARNING SPACE</small><h1>Good afternoon, learner ✦</h1><p>Small steps today, big progress tomorrow. Keep going!</p></div><div className="heroicon"><Brain size={48} /></div></div><div className="stats">{[['Learning progress', '45%', 'Across your courses', Target], ['Study time', '6.5 hrs', 'This week', Clock3], ['Current streak', '4 days', "You're on a roll!", Flame], ['Quiz score', savedProgress.bestQuizScore === null ? '—' : `${savedProgress.bestQuizScore}%`, savedProgress.attempts ? `${savedProgress.attempts} saved attempts` : 'No saved attempts', Trophy]].map(([l, v, n, Icon]) => <div className="stat" key={l}><Icon /><small>{l}</small><b>{v}</b><em>{n}</em></div>)}</div><div className="heading"><div><h2>Continue learning</h2><p>Pick up right where you left off.</p></div><button className="link" onClick={() => P('My learning')}>View all courses →</button></div><div className="courses">{courses.map(c => <Course key={c.name} c={c} click={() => P('My learning')} />)}</div><div className="lower"><div className="panel"><h3>Your weekly activity</h3><p>You're building a great habit.</p><div className="bars">{[45, 70, 35, 85, 55, 95, 25].map((v, i) => <div key={i}><i style={{ height: v + '%' }} /><small>{'MTWTFSS'[i]}</small></div>)}</div></div><div className="panel"><Target /><h3>Weekly goal</h3><p>Complete 5 learning sessions this week.</p><div className="track"><i style={{ width: '60%' }} /></div><small>3 of 5 sessions · 60%</small></div></div></section>}
        {page === 'My learning' && <section><div className="eyebrow">YOUR COURSES</div><h1>My learning</h1><p>Keep building your skills, one lesson at a time.</p><div className="search"><Search /><input placeholder="Search your courses..." value={search} onChange={e => S(e.target.value)} /></div><div className="courses">{courses.filter(c => c.name.toLowerCase().includes(search.toLowerCase())).map(c => <Course key={c.name} c={c} click={() => P('AI tutor')} />)}</div></section>}
        {page === 'AI tutor' && <section className="tutor">
            <div className="eyebrow">✦ YOUR STUDY COMPANION</div><h1>AI tutor</h1><p>Ask questions and explore concepts at your own pace.</p>
            <div className="chat">
                <div className="chathead"><Brain /><div><b>LearnTwin Tutor</b><small className={'api-status ' + apiStatus}>{apiStatus === 'ready' ? `${apiProviders.length} providers ready · starts with ${apiProviders[0]} · ${lang}` : apiStatus === 'needs-key' ? 'No AI provider keys configured' : apiStatus === 'offline' ? 'AI server offline' : 'Checking AI providers...'}</small></div><label>AI FALLBACK</label></div>
                <div className="messages" aria-live="polite">
                    {chat.map((item, index) => <div key={item.id || index} className={'bubble ' + item.by}>{item.msg}</div>)}
                    {sending && <div className="bubble tutor waiting">Trying configured AI providers…</div>}
                </div>
                <div className="suggest">{['Explain C pointers simply', 'What is HTML?', 'Give me a SQL example'].map((suggestion, index) => <button key={index} onClick={() => I(suggestion)}>{suggestion}</button>)}</div>
                <form onSubmit={send}><input value={input} onChange={e => I(e.target.value)} placeholder="Ask your study question..." aria-label="Ask your study question" /><button disabled={sending || !input.trim()}><MessageCircle size={16} /> {sending ? 'Thinking…' : 'Send'}</button></form>
            </div>
            <small className="notice">{apiStatus === 'ready'
                ? 'Tutor questions are sent to the configured AI providers in fallback order. API keys stay on the server.'
                : apiStatus === 'needs-key'
                    ? <>Add one or more AI provider keys to the local <code>.env</code> file to enable AI. <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Get a Gemini API key</a>.</>
                    : apiStatus === 'offline'
                        ? <>Start the AI server with <code>npm run api</code>, then reload this page.</>
                        : 'Connecting to configured AI providers…'}</small>
        </section>}
        {page === 'Practice quiz' && <section className="quiz"><div className="eyebrow">CHECK YOUR KNOWLEDGE</div><h1>Practice quiz</h1><p>Quick questions to help you remember what you've learned.</p><div className="panel quizbox"><small className="progress-sync">{progressStatus === 'ready' ? `Supabase progress synced · ${savedProgress.attempts} saved attempts` : progressStatus === 'saving' ? 'Saving quiz progress…' : progressStatus === 'error' ? 'Progress sync failed · check Supabase settings' : progressStatus === 'not-configured' ? 'Supabase is not configured · result is not synced' : 'Connecting to Supabase progress…'}</small>{done ? <><Trophy size={40} /><h2>Quiz completed!</h2><p>You scored {score} out of {qs.length}.</p>{progressStatus === 'error' && <button onClick={completeQuiz}>Retry progress sync</button>}<button onClick={() => { Q(0); A(-1); V(0); D(false) }}>Try again</button></> : <><small>QUESTION {qi + 1} / {qs.length}</small><div className="track"><i style={{ width: ((qi + 1) / qs.length * 100) + '%' }} /></div><h2>{qs[qi].q}</h2>{qs[qi].a.map((x, i) => <button key={`${qi}-${x}`} className={'option ' + (choice !== -1 && i === qs[qi].correct ? 'correct' : choice === i ? 'wrong' : '')} onClick={() => answer(i)}>{String.fromCharCode(65 + i)}. &nbsp; {x}{choice !== -1 && i === qs[qi].correct && <CheckCircle2 />}</button>)}{choice !== -1 && <p className="explain">{choice === qs[qi].correct ? 'Correct! ' : 'Not quite. '}{qs[qi].why}</p>}<div className="quizfoot"><span>{score} correct so far</span><button disabled={choice === -1 || progressStatus === 'checking' || progressStatus === 'saving'} onClick={() => qi === qs.length - 1 ? completeQuiz() : (Q(qi + 1), A(-1))}>{qi === qs.length - 1 ? 'See result' : 'Next question'} →</button></div></>}</div></section>}
        <footer>© 2026 LearnTwin <span>Learn together. Grow smarter.</span></footer></main></div>
}
function Course({ c, click }) { return <button className="course" onClick={click}><div className={'courseicon ' + c.tone}>{c.icon}</div><small>{c.type} · {c.level}</small><h3>{c.name}</h3><p>Next: {c.next}</p><div className="row"><small>Progress</small><b>{c.progress}%</b></div><div className="track"><i style={{ width: c.progress + '%' }} /></div><div className="coursefoot">{c.lessons} lessons <span>Continue →</span></div></button> }