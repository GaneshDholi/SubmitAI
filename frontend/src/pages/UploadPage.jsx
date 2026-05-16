import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { FileAudio, FileText, FileVideo, HardDrive, Loader2, Zap } from 'lucide-react';
import Upload from '../components/Upload';
import { getAllDocuments, MAX_UPLOAD_SIZE_BYTES, MAX_UPLOAD_SIZE_LABEL } from '../services/api';

const filterOptions = [
  { id: 'all', label: 'Quick Upload', icon: Zap, empty: 'No files uploaded yet.' },
  { id: 'pdf', label: 'PDF Documents', icon: FileText, empty: 'No PDF documents yet.' },
  { id: 'audio', label: 'Audio Clips', icon: FileAudio, empty: 'No audio clips yet.' },
  { id: 'video', label: 'Video Files', icon: FileVideo, empty: 'No video files yet.' },
];

const UploadPage = () => {
  const rootRef = useRef(null);
  const [documents, setDocuments] = useState([]);
  const [activeFilter, setActiveFilter] = useState('all');
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadDocuments = () => {
    setLoadingDocs(true);
    setLoadError('');
    getAllDocuments()
      .then((result) => setDocuments(result.documents || []))
      .catch(() => setLoadError('Could not load documents from MongoDB. Check backend and Atlas connection.'))
      .finally(() => setLoadingDocs(false));
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const panels = gsap.utils.toArray('.upload-animate');
      const cards = gsap.utils.toArray('.real-file-card');
      if (panels.length) gsap.from(panels, { y: 28, opacity: 0, duration: 0.75, stagger: 0.1, ease: 'power3.out' });
      if (cards.length) gsap.from(cards, { y: 18, opacity: 0, duration: 0.55, stagger: 0.06, ease: 'power3.out' });
    }, rootRef);
    return () => ctx.revert();
  }, [activeFilter, documents.length]);

  const filteredDocuments = useMemo(() => {
    if (activeFilter === 'all') return documents;
    return documents.filter((doc) => doc.file_type === activeFilter);
  }, [activeFilter, documents]);

  const usedBytes = documents.reduce((sum, doc) => sum + Number(doc.file_size || 0), 0);
  const storagePercent = Math.min(100, Math.round((usedBytes / MAX_UPLOAD_SIZE_BYTES) * 100));
  const activeOption = filterOptions.find((option) => option.id === activeFilter) || filterOptions[0];

  const animateCardIn = (event) => {
    gsap.to(event.currentTarget, {
      y: -8,
      scale: 1.015,
      boxShadow: '0 30px 70px rgba(80,58,160,.18)',
      borderColor: '#cbbcff',
      duration: 0.22,
      ease: 'power2.out',
    });
    gsap.to(event.currentTarget.querySelector('.recent-file-glow'), {
      opacity: 1,
      scaleX: 1,
      duration: 0.26,
      ease: 'power2.out',
    });
  };

  const animateCardOut = (event) => {
    gsap.to(event.currentTarget, {
      y: 0,
      scale: 1,
      boxShadow: '0 14px 36px rgba(80,58,160,.08)',
      borderColor: '#e7e2f5',
      duration: 0.24,
      ease: 'power2.out',
    });
    gsap.to(event.currentTarget.querySelector('.recent-file-glow'), {
      opacity: 0,
      scaleX: 0.35,
      duration: 0.2,
      ease: 'power2.out',
    });
  };

  return (
    <main className="page workspace-page" ref={rootRef}>
      <section className="upload-layout upload-animate stitch-upload-page">
        <aside className="glass-card upload-menu">
          {filterOptions.map(({ id, label, icon: Icon }) => (
            <button
              className={activeFilter === id ? 'active' : ''}
              key={id}
              onClick={() => setActiveFilter(id)}
              type="button"
            >
              <Icon size={18} />
              {label}
              <span>{id === 'all' ? documents.length : documents.filter((doc) => doc.file_type === id).length}</span>
            </button>
          ))}
          <div className="storage-card">
            <span>Storage Usage</span>
            <div><i style={{ width: `${storagePercent}%` }} /></div>
            <small>{formatBytes(usedBytes)} of {MAX_UPLOAD_SIZE_LABEL} used</small>
          </div>
        </aside>

        <div className="upload-content">
          <div className="glass-card upload-main">
            <Upload
              fileTypeFilter={activeFilter}
              onUploadSuccess={(doc) => {
                setDocuments((current) => [doc, ...current.filter((item) => item.file_id !== doc.file_id)]);
                loadDocuments();
              }}
            />
          </div>

          <div className="section-row">
            <h2>{activeFilter === 'all' ? 'Recent Files' : activeOption.label}</h2>
            {loadingDocs && <span className="muted inline-status"><Loader2 size={15} className="spin" /> Loading MongoDB files</span>}
          </div>

          {loadError && <p className="status-error">{loadError}</p>}

          <div className="stitch-recent-grid">
            {!loadingDocs && filteredDocuments.length === 0 && (
              <article className="empty-files-panel">
                <HardDrive size={26} />
                <h3>{activeOption.empty}</h3>
                <p>Use the upload box above to add files for this section.</p>
              </article>
            )}

            {filteredDocuments.slice(0, 9).map((doc) => {
              const Icon = getFileIcon(doc.file_type);
              const isReady = (doc.processing_status || 'ready') === 'ready';
              return (
                <article
                  className="file-card real-file-card"
                  key={doc.file_id}
                  onMouseEnter={animateCardIn}
                  onMouseLeave={animateCardOut}
                >
                  <span className="recent-file-glow" />
                  <div className="recent-file-top">
                    <Icon size={22} />
                    <span className={`status-chip ${doc.processing_status || 'ready'}`}>
                      {formatStatus(doc.processing_status)}
                    </span>
                  </div>
                  <h3>{doc.filename}</h3>
                  <p>{formatBytes(doc.file_size || 0)} - {formatType(doc.file_type)}</p>
                  <span className="progress-line"><i style={{ width: isReady ? '100%' : '48%' }} /></span>
                  <div className="card-actions">
                    <Link to={`/chat/${doc.file_id}`}>Chat</Link>
                    <Link to={`/summaries/${doc.file_id}`}>Summary</Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </main>
  );
};

const getFileIcon = (fileType) => {
  if (fileType === 'audio') return FileAudio;
  if (fileType === 'video') return FileVideo;
  return FileText;
};

const formatType = (fileType) => {
  if (fileType === 'audio') return 'Audio file';
  if (fileType === 'video') return 'Video file';
  return 'PDF document';
};

const formatStatus = (status = 'ready') => {
  if (status === 'processing') return 'Processing';
  if (status === 'failed') return 'Failed';
  return 'Ready';
};

const formatBytes = (bytes) => {
  const value = Number(bytes || 0);
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
};

export default UploadPage;
