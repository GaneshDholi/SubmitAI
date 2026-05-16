import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { BarChart3, FileAudio, FileText, FileVideo, PlayCircle, Sparkles, UploadCloud } from 'lucide-react';
import { getAllDocuments } from '../services/api';

const Dashboard = () => {
  const [documents, setDocuments] = useState([]);
  const rootRef = useRef(null);

  useEffect(() => {
    getAllDocuments().then((result) => setDocuments(result.documents || [])).catch(() => setDocuments([]));
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.dashboard-hero-copy, .dashboard-art, .stagger-in', { y: 28, opacity: 0, duration: 0.75, stagger: 0.08, ease: 'power3.out' });
      gsap.to('.dashboard-float', { y: -14, duration: 2.4, repeat: -1, yoyo: true, ease: 'sine.inOut', stagger: 0.2 });
      gsap.from('.glass-card', {
        scrollTrigger: { trigger: '.stat-grid', start: 'top 82%' },
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.06,
        ease: 'power2.out',
      });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  const stats = [
    { label: 'Files indexed', value: documents.length, icon: FileText },
    { label: 'Media transcripts', value: documents.filter((doc) => doc.file_type !== 'pdf').length, icon: FileAudio },
    { label: 'Vector retrieval', value: 'FAISS', icon: BarChart3 },
  ];

  return (
    <main className="page workspace-page" ref={rootRef}>
      <section className="dashboard-hero">
        <div className="dashboard-hero-copy">
          <span className="pill">Neural analysis active</span>
          <h1>Workspace command center</h1>
          <p>Upload, summarize, ask questions, and jump into exact media moments from one connected backend.</p>
          <div className="dashboard-actions">
            <Link className="btn primary" to="/upload"><UploadCloud size={18} /> Quick upload</Link>
            <Link className="btn demo" to="/chat"><PlayCircle size={17} /> Ask Lumina</Link>
          </div>
        </div>
        <div className="dashboard-art" aria-hidden="true">
          <img src="https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1100&q=90" alt="" />
          <div className="dashboard-float metric-one"><Sparkles size={18} /> AI analysis ready</div>
          <div className="dashboard-float metric-two"><BarChart3 size={18} /> 95% coverage</div>
        </div>
      </section>

      <section className="stat-grid stagger-in">
        {stats.map(({ label, value, icon: Icon }) => (
          <article className="glass-card stat-card" key={label}>
            <Icon size={21} />
            <strong>{value}</strong>
            <span>{label}</span>
          </article>
        ))}
      </section>

      <section className="content-grid stagger-in">
        <div className="glass-card wide">
          <div className="section-row">
            <h2>Recent files</h2>
            <Link to="/upload">Add more</Link>
          </div>
          <div className="file-grid">
            {documents.length === 0 && <p className="muted">No uploads yet. Start with a PDF, audio clip, or video.</p>}
            {documents.slice(0, 6).map((doc) => (
              <article className="file-card" key={doc.file_id}>
                <FileIcon fileType={doc.file_type} />
                <h3>{doc.filename}</h3>
                <p>{doc.file_type} • {(doc.timestamps || []).length} moments</p>
                <div className="card-actions">
                  <Link to={`/chat/${doc.file_id}`}>Chat</Link>
                  <Link to={`/summaries/${doc.file_id}`}>Summary</Link>
                </div>
              </article>
            ))}
          </div>
        </div>

        <aside className="glass-card">
          <Sparkles size={24} />
          <h2>Bonus stack</h2>
          <ul className="clean-list">
            <li>Groq API provider</li>
            <li>Streaming chat responses</li>
            <li>FAISS semantic retrieval fallback</li>
            <li>API-key auth gate</li>
            <li>Redis-ready cache and rate limit</li>
          </ul>
          <Link className="btn ghost" to="/settings">Configure keys</Link>
        </aside>
      </section>
    </main>
  );
};

const FileIcon = ({ fileType }) => {
  if (fileType === 'audio') return <FileAudio size={22} />;
  if (fileType === 'video') return <FileVideo size={22} />;
  return <FileText size={22} />;
};

export default Dashboard;
