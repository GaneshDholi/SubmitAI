import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  BarChart3,
  Bot,
  Clock3,
  FileAudio,
  FileText,
  FileVideo,
  Loader2,
  PlayCircle,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { getAllDocuments, getUploadErrorMessage, MAX_UPLOAD_SIZE_BYTES, MAX_UPLOAD_SIZE_LABEL, uploadFile } from '../services/api';

gsap.registerPlugin(ScrollTrigger);

const Home = () => {
  const rootRef = useRef(null);
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [documents, setDocuments] = useState([]);

  useEffect(() => {
    getAllDocuments()
      .then((result) => setDocuments(result.documents || []))
      .catch(() => setDocuments([]));
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.landing-kicker, .landing-title, .landing-subtitle, .landing-hero-actions', {
        y: 34,
        opacity: 0,
        duration: 0.9,
        stagger: 0.1,
        ease: 'power3.out',
      });

      gsap.to('.dashboard-float', {
        y: -14,
        duration: 2.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        stagger: 0.2,
      });

      gsap.utils.toArray('.reveal-on-scroll').forEach((section) => {
        const revealItems = section.querySelectorAll('.reveal-item');
        if (!revealItems.length) return;

        gsap.from(revealItems, {
          scrollTrigger: {
            trigger: section,
            start: 'top 78%',
            toggleActions: 'play none none reverse',
          },
          y: 42,
          opacity: 0,
          duration: 0.75,
          stagger: 0.1,
          ease: 'power3.out',
        });
      });

      const workflowSteps = gsap.utils.toArray('.workflow-step');
      const workflowTimeline = gsap.timeline({ repeat: -1, repeatDelay: 0.2 });
      workflowSteps.forEach((step) => {
        const icon = step.querySelector('.workflow-step-icon');
        const pulse = step.querySelector('.workflow-step-pulse');
        if (!icon || !pulse) return;

        workflowTimeline
          .to(step, { '--stepGlow': 1, duration: 0.2, ease: 'power2.out' })
          .to(icon, { y: -10, scale: 1.12, duration: 0.36, ease: 'back.out(2)' }, '<')
          .to(pulse, { scaleX: 1, duration: 0.72, ease: 'power2.inOut' }, '<')
          .to(icon, { y: 0, scale: 1, duration: 0.36, ease: 'power2.inOut' }, '+=0.35')
          .to(step, { '--stepGlow': 0, duration: 0.28, ease: 'power2.inOut' }, '<')
          .set(pulse, { scaleX: 0 });
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  const features = [
    { icon: Bot, title: 'PDF Q&A', desc: 'Ask questions about complex legal documents or research papers and get instant, sourced answers.' },
    { icon: Clock3, title: 'Video Timestamps', desc: 'Jump directly to the relevant part of a lecture or meeting with automatic key moments.' },
    { icon: Sparkles, title: 'AI Summaries', desc: 'Distill hours of content into minutes of reading with crisp takeaways and next actions.' },
    { icon: FileAudio, title: 'Audio Transcription', desc: 'Convert interviews and voice notes into clean, searchable text with moment detection.' },
  ];

  const stats = [
    { label: 'Files indexed', value: documents.length, icon: FileText },
    { label: 'Media transcripts', value: documents.filter((doc) => doc.file_type !== 'pdf').length, icon: FileAudio },
    { label: 'Vector retrieval', value: 'FAISS', icon: BarChart3 },
  ];

  const fileIcon = (type) => {
    if (type === 'audio') return FileAudio;
    if (type === 'video') return FileVideo;
    return FileText;
  };

  const onDrop = useCallback(async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file || uploading) return;

    setUploading(true);
    setUploadProgress(0);
    setUploadError('');

    try {
      const result = await uploadFile(file, setUploadProgress);
      setDocuments((current) => [result, ...current.filter((doc) => doc.file_id !== result.file_id)]);
      navigate(`/chat/${result.file_id}`);
    } catch (error) {
      setUploadError(getUploadErrorMessage(error));
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }, [navigate, uploading]);

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    onDropRejected: (rejections) => {
      const tooLarge = rejections.some(({ errors }) => errors.some((error) => error.code === 'file-too-large'));
      setUploadError(
        tooLarge
          ? `File is too large. Maximum upload size is ${MAX_UPLOAD_SIZE_LABEL}.`
          : 'Unsupported file type. Please choose a PDF, audio file, or video file.'
      );
    },
    noClick: true,
    accept: {
      'application/pdf': ['.pdf'],
      'audio/*': ['.mp3', '.wav', '.m4a'],
      'video/*': ['.mp4', '.mov', '.avi', '.mkv'],
    },
    maxSize: MAX_UPLOAD_SIZE_BYTES,
    maxFiles: 1,
    multiple: false,
  });

  return (
    <main className="landing" ref={rootRef}>
      <section className="page landing-hero unified-main-hero">
        <span className="landing-kicker">AI document and multimedia workspace</span>
        <h1 className="landing-title">
          Chat With <span>PDFs, Audio &amp; Videos</span> Using AI
        </h1>
        <p className="landing-subtitle">
          Unlock insights from any media format. Lumina transcribes, summarizes, and answers questions from your documents and multimedia files instantly.
        </p>
        <div className="landing-hero-actions">
          <Link className="btn primary" to="/upload"><UploadCloud size={18} /> Quick upload</Link>
          <Link className="btn demo" to="/chat"><PlayCircle size={17} /> Ask Lumina</Link>
        </div>
      </section>

      <section className="page insight-section reveal-on-scroll">
        <div className="insight-copy reveal-item">
          <span className="workflow-pill">Workspace preview</span>
          <h2>Every upload becomes a searchable AI workspace.</h2>
          <p>
            Drop a PDF, class recording, or product demo. Lumina extracts text, builds semantic chunks, prepares summaries, and keeps chat answers grounded in your uploaded file.
          </p>
          <div className="insight-points">
            <span><Sparkles size={16} /> Groq-powered answers</span>
            <span><BarChart3 size={16} /> FAISS retrieval</span>
            <span><Clock3 size={16} /> Media moments</span>
          </div>
        </div>
        <div className="dashboard-art reveal-item" aria-hidden="true">
          <img
            src="https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1100&q=90"
            alt=""
            loading="lazy"
            decoding="async"
          />
          <div className="dashboard-float metric-one"><Sparkles size={18} /> AI analysis ready</div>
          <div className="dashboard-float metric-two"><BarChart3 size={18} /> {documents.length} files indexed</div>
        </div>
      </section>

      <section className="page landing-upload-card reveal-on-scroll">
        <div className="section-heading reveal-item">
          <span className="workflow-pill">Drag and drop</span>
          <h2>Upload any file in one smooth move</h2>
          <p>Drop a PDF, video, or audio file and Lumina starts preparing answers right away.</p>
        </div>
        <div
          {...getRootProps()}
          className={`landing-dropzone reveal-item ${isDragActive ? 'active' : ''} ${uploading ? 'uploading' : ''}`}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') open();
          }}
        >
          <input {...getInputProps()} />
          <div className="upload-orbit" aria-hidden="true">
            <span className="orbit-ring" />
            <span className="orbit-core"><UploadCloud size={28} /></span>
            <span className="orbit-file orbit-file-one"><FileText size={22} /></span>
            <span className="orbit-file orbit-file-two"><FileVideo size={22} /></span>
            <span className="orbit-file orbit-file-three"><FileAudio size={22} /></span>
          </div>
          <h2>{uploading ? uploadProgress < 100 ? `Uploading ${uploadProgress}%` : 'Analyzing file...' : isDragActive ? 'Drop your file here' : 'Drag and drop your files'}</h2>
          <p>Support for .pdf, .mp4, .mov, .mp3, and .wav up to {MAX_UPLOAD_SIZE_LABEL}</p>
          {uploading && (
            <div className="upload-progress" aria-label="Upload progress">
              <span style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
          <button className="btn soft" type="button" onClick={open} disabled={uploading}>
            {uploading ? <Loader2 size={16} className="spin" /> : null}
            {uploading ? 'Processing file' : 'Select from local drive'}
          </button>
          {uploadError && <p className="landing-upload-error">{uploadError}</p>}
        </div>
      </section>

      <section className="page workspace-section reveal-on-scroll">
        <div className="stat-grid reveal-item">
          {stats.map(({ label, value, icon: Icon }) => (
            <article className="glass-card stat-card" key={label}>
              <Icon size={21} />
              <strong>{value}</strong>
              <span>{label}</span>
            </article>
          ))}
        </div>

        <div className="content-grid unified-content">
          <div className="glass-card wide recent-panel reveal-item">
            <div className="section-row">
              <h2>Recent files</h2>
              <Link to="/upload">Add more</Link>
            </div>
            <div className="file-list">
              {documents.length === 0 && <p className="muted">No uploads yet. Start with a PDF, audio clip, or video.</p>}
              {documents.slice(0, 6).map((doc) => {
                const Icon = fileIcon(doc.file_type);
                return (
                  <article className="file-card" key={doc.file_id}>
                    <span className="file-card-icon"><Icon size={21} /></span>
                    <div>
                      <h3>{doc.filename}</h3>
                      <p>{doc.file_type} • {(doc.timestamps || []).length} moments</p>
                    </div>
                    <div className="card-actions">
                      <Link to={`/chat/${doc.file_id}`}>Chat</Link>
                      <Link to={`/summaries/${doc.file_id}`}>Summary</Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <aside className="glass-card bonus-panel reveal-item">
            <Sparkles size={24} />
            <h2>Bonus stack</h2>
            <ul className="clean-list">
              <li>Groq API provider</li>
              <li>Streaming chat responses</li>
              <li>FAISS semantic retrieval fallback</li>
              <li>JWT and API-key auth</li>
              <li>Redis-ready cache and rate limit</li>
            </ul>
          </aside>
        </div>
      </section>

      <section id="features" className="page landing-feature-grid reveal-on-scroll">
        <div className="section-heading reveal-item">
          <span className="workflow-pill">Benefits</span>
          <h2>Everything your files can do after upload</h2>
        </div>
        <div className="feature-card-grid">
          {features.map(({ icon: Icon, title, desc }) => (
            <article className="landing-feature-card reveal-item" key={title}>
              <span className="feature-icon"><Icon size={21} /></span>
              <h3>{title}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="workflow" className="page landing-workflow reveal-on-scroll">
        <span className="workflow-pill">Workflow</span>
        <h2>How Lumina AI Works</h2>
        <div className="workflow-line">
          <article className="workflow-step reveal-item">
            <span className="workflow-step-pulse" />
            <span className="workflow-step-icon"><UploadCloud size={24} /></span>
            <h3>1. Upload</h3>
            <p>Drop any PDF, video, or audio file into the workspace.</p>
          </article>
          <article className="workflow-step reveal-item">
            <span className="workflow-step-pulse" />
            <span className="workflow-step-icon"><Sparkles size={24} /></span>
            <h3>2. AI Analysis</h3>
            <p>The backend extracts text, transcribes media, indexes chunks, and prepares context.</p>
          </article>
          <article className="workflow-step reveal-item">
            <span className="workflow-step-pulse" />
            <span className="workflow-step-icon"><Bot size={24} /></span>
            <h3>3. Chat</h3>
            <p>Ask natural questions and get answers grounded in your selected upload.</p>
          </article>
        </div>
      </section>

      <section id="pricing" className="page landing-cta reveal-on-scroll">
        <h2>Ready to change how you consume media?</h2>
        <p>Upload your next assignment, lecture, or product demo and let Lumina turn it into a working knowledge base.</p>
        <Link className="btn cta-button" to="/upload">Get Started Now</Link>
        <small>No credit card required - local workspace ready</small>
      </section>

      <footer id="api" className="landing-footer">
        <strong>Lumina AI</strong>
        <nav>
          <a href="#features">Privacy Policy</a>
          <a href="#features">Terms of Service</a>
          <a href="#features">Security</a>
          <a href="#features">Contact Us</a>
        </nav>
        <span>© 2024 Lumina AI. All rights reserved.</span>
      </footer>
    </main>
  );
};

export default Home;
