import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { gsap } from 'gsap';
import { Clock3, Eye, FileAudio, FileText, FileVideo, Info, Loader2, Search, Sparkles } from 'lucide-react';
import MediaPlayer from '../components/MediaPlayer';
import { getAllDocuments, getSummary } from '../services/api';

const SummaryPage = () => {
  const { fileId } = useParams();
  const [documents, setDocuments] = useState([]);
  const [selectedId, setSelectedId] = useState(fileId || '');
  const [summary, setSummary] = useState('');
  const [activeTimestamp, setActiveTimestamp] = useState(null);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef(null);
  const transcriptRef = useRef(null);
  const summaryCacheRef = useRef({});
  const summaryInFlightRef = useRef({});

  const loadDocuments = () => {
    getAllDocuments().then((result) => {
      const docs = sortDocuments(result.documents || []);
      setDocuments(docs);
      setSelectedId((current) => current || docs[0]?.file_id || '');
    }).catch(() => setDocuments([]));
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  useEffect(() => {
    if (!documents.some((doc) => doc.processing_status === 'processing')) return undefined;
    const timer = window.setInterval(loadDocuments, 5000);
    return () => window.clearInterval(timer);
  }, [documents]);

  useEffect(() => {
    if (fileId) setSelectedId(fileId);
  }, [fileId]);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.summary-animate', { y: 20, opacity: 0, duration: 0.55, stagger: 0.06, ease: 'power3.out' });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  const selected = documents.find((doc) => doc.file_id === selectedId);
  const selectedProcessing = selected?.processing_status === 'processing';
  const selectedFailed = selected?.processing_status === 'failed';
  const selectedIsMedia = selected?.file_type === 'audio' || selected?.file_type === 'video';
  const hasSelected = Boolean(selected);
  const selectedStatus = selected?.processing_status || 'ready';
  const selectedTextLength = selected?.extracted_text?.length || 0;
  const selectedProcessingError = selected?.processing_error || '';
  const selectedServerSummary = selected?.summary || '';
  const transcriptText = selected?.timestamps?.length
    ? selected.timestamps.map((item) => item.text).filter(Boolean).join('\n\n')
    : selected?.extracted_text || '';

  useEffect(() => {
    if (!selectedId || !hasSelected) return;
    if (selectedProcessing) {
      setLoading(false);
      setSummary('This file is still processing. The summary will appear automatically once transcription and indexing finish.');
      return;
    }
    if (selectedFailed) {
      setLoading(false);
      setSummary(`Processing failed: ${selectedProcessingError || 'unknown error'}`);
      return;
    }
    if (!selectedTextLength) {
      setLoading(false);
      setSummary('No extracted text is available for this file yet.');
      return;
    }
    if (selectedServerSummary) {
      summaryCacheRef.current[selectedId] = selectedServerSummary;
      setLoading(false);
      setSummary(selectedServerSummary);
      return;
    }
    if (summaryCacheRef.current[selectedId]) {
      setLoading(false);
      setSummary(summaryCacheRef.current[selectedId]);
      return;
    }
    if (summaryInFlightRef.current[selectedId]) {
      return;
    }

    summaryInFlightRef.current[selectedId] = true;
    setLoading(true);
    getSummary(selectedId)
      .then((result) => {
        summaryCacheRef.current[selectedId] = result.summary;
        setSummary(result.summary);
      })
      .catch((error) => setSummary(readSummaryError(error)))
      .finally(() => {
        summaryInFlightRef.current[selectedId] = false;
        setLoading(false);
      });
  }, [selectedId, hasSelected, selectedStatus, selectedTextLength, selectedProcessingError, selectedServerSummary, selectedProcessing, selectedFailed]);

  return (
    <main className="page workspace-page summary-page" ref={rootRef}>
      <section className="summary-heading summary-animate">
        <div>
          <span className="breadcrumb">Workspace / Summaries / {selected?.filename || 'Document'}</span>
          <h1>Summary workspace</h1>
          <p>Review the AI summary, full source text, media playback, and document metadata in one place.</p>
        </div>
        <div className="summary-toolbar">
          <button className="btn ghost" type="button" onClick={() => transcriptRef.current?.scrollIntoView({ behavior: 'smooth' })}>
            <Eye size={17} /> Source
          </button>
          <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
            {documents.map((doc) => <option value={doc.file_id} key={doc.file_id}>{doc.filename}</option>)}
          </select>
        </div>
      </section>

      <section className="summary-grid summary-animate">
        <article className="glass-card summary-main">
          <div className="section-row">
            <h2><Sparkles size={22} /> Executive summary</h2>
            {loading && <span className="inline-status"><Loader2 size={16} className="spin" /> Generating</span>}
          </div>
          <div className="summary-body">
            <p className="summary-text">{loading ? 'Generating summary...' : summary || 'Upload a file to generate a summary.'}</p>
          </div>
        </article>

        <aside className="summary-side">
          <div className="glass-card metadata-card">
            <h2><Info size={20} /> Metadata</h2>
            <dl className="metadata">
              <dt>File name</dt><dd>{selected?.filename || '-'}</dd>
              <dt>Type</dt><dd><DocIcon fileType={selected?.file_type} /> {selected?.file_type || '-'}</dd>
              <dt>Status</dt><dd>{selected?.processing_status || 'ready'}</dd>
              <dt>Transcript moments</dt><dd>{selected?.timestamps?.length || 0}</dd>
              <dt>Chunks indexed</dt><dd>{selected?.chunks?.length || 0}</dd>
            </dl>
          </div>

          {selectedIsMedia && (
            <div className="glass-card summary-player-card">
              <MediaPlayer
                fileUrl={selected?.file_url}
                fileType={selected?.file_type}
                timestamp={activeTimestamp}
                timestamps={selected?.key_moments || selected?.timestamps || []}
                onTimestamp={setActiveTimestamp}
              />
            </div>
          )}
        </aside>

        <article className="glass-card transcript-card" ref={transcriptRef}>
          <div className="section-row">
            <h2><FileText size={21} /> Full source text</h2>
            <div className="search-pill"><Search size={16} /> Search</div>
          </div>
          {selected?.timestamps?.length ? (
            <div className="transcript-list">
              {selected.timestamps.map((item) => (
                <button className="transcript-row" key={item.start_time} onClick={() => setActiveTimestamp(item.start_time)} type="button">
                  <strong><Clock3 size={13} /> {formatTime(item.start_time)}</strong>
                  <span>{item.text}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="summary-text transcript-full-text">{transcriptText || 'No transcript content loaded.'}</p>
          )}
        </article>
      </section>
    </main>
  );
};

const DocIcon = ({ fileType }) => {
  if (fileType === 'audio') return <FileAudio size={16} />;
  if (fileType === 'video') return <FileVideo size={16} />;
  return <FileText size={16} />;
};

const sortDocuments = (docs) => [...docs].sort((a, b) => {
  const readyScore = (doc) => doc.processing_status === 'ready' || !doc.processing_status ? 1 : 0;
  return (
    readyScore(b) - readyScore(a)
    || (b.extracted_text?.length || 0) - (a.extracted_text?.length || 0)
    || (b.timestamps?.length || 0) - (a.timestamps?.length || 0)
  );
});

const readSummaryError = (error) => {
  if (error.response?.status === 409) return 'This file is still processing. The summary will appear when transcription is complete.';
  if (error.response?.status === 422) return error.response.data?.detail || 'This file could not be processed.';
  if (error.response?.status === 400) return error.response.data?.detail || 'No extracted text is available for this file.';
  return 'Could not generate summary. Check backend keys/settings.';
};

const formatTime = (seconds = 0) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
};

export default SummaryPage;
