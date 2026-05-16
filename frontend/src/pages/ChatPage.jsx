import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { gsap } from 'gsap';
import {
  AudioLines,
  Bot,
  Clock3,
  FileAudio,
  FileText,
  FileVideo,
  Library,
  Loader2,
  Maximize2,
  Play,
  SendHorizontal,
  Sparkles,
  UploadCloud,
  UserRound,
  X,
} from 'lucide-react';
import MediaPlayer from '../components/MediaPlayer';
import { generateKeyMoments, getAllDocuments, getApiKey, getAuthToken, streamQuestion } from '../services/api';

const ChatPage = () => {
  const { fileId } = useParams();
  const [documents, setDocuments] = useState([]);
  const [selectedId, setSelectedId] = useState(fileId || '');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([{ role: 'assistant', content: 'Choose a file and ask anything about it.' }]);
  const [activeTimestamp, setActiveTimestamp] = useState(null);
  const [activeEndTimestamp, setActiveEndTimestamp] = useState(null);
  const [playbackRequestId, setPlaybackRequestId] = useState(0);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [generatingKeyMoments, setGeneratingKeyMoments] = useState(false);
  const [keyMomentRequestIds, setKeyMomentRequestIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef(null);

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
    setMediaModalOpen(false);
    setActiveTimestamp(null);
    setActiveEndTimestamp(null);
  }, [selectedId]);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const panels = gsap.utils.toArray('.chat-animate');
      const docItems = gsap.utils.toArray('.chat-doc-item');
      if (panels.length) gsap.from(panels, { y: 24, opacity: 0, duration: 0.7, stagger: 0.08, ease: 'power3.out' });
      if (docItems.length) gsap.from(docItems, { x: -14, opacity: 0, duration: 0.42, stagger: 0.04, ease: 'power2.out' });
    }, rootRef);
    return () => ctx.revert();
  }, [documents.length]);

  const selected = documents.find((doc) => doc.file_id === selectedId);
  const selectedProcessing = selected?.processing_status === 'processing';
  const selectedFailed = selected?.processing_status === 'failed';
  const selectedIsLegacyLocalFile = selected?.file_url?.startsWith('/uploads/');
  const selectedPlayable = selected?.file_url && !selectedIsLegacyLocalFile;
  const keyMoments = selected?.key_moments?.length ? selected.key_moments : [];
  const hasAuth = Boolean(getAuthToken() || getApiKey());

  useEffect(() => {
    if (!selected || selected.file_type === 'pdf' || selected.processing_status === 'processing') return;
    if (selected.key_moments?.length || !selected.timestamps?.length || generatingKeyMoments) return;
    if (keyMomentRequestIds.includes(selected.file_id)) return;

    setGeneratingKeyMoments(true);
    setKeyMomentRequestIds((current) => [...current, selected.file_id]);
    generateKeyMoments(selected.file_id)
      .then((result) => {
        setDocuments((current) => current.map((doc) => (
          doc.file_id === selected.file_id
            ? { ...doc, key_moments: result.key_moments || [] }
            : doc
        )));
      })
      .catch(() => {})
      .finally(() => setGeneratingKeyMoments(false));
  }, [selected, generatingKeyMoments, keyMomentRequestIds]);

  const playMoment = (timestamp, endTimestamp) => {
    if (timestamp === null || timestamp === undefined) return;
    const start = Number(timestamp) || 0;
    const end = Number(endTimestamp);
    setActiveTimestamp(start);
    setActiveEndTimestamp(Number.isFinite(end) && end > start ? end : null);
    setPlaybackRequestId((current) => current + 1);
    if ((selected?.file_type === 'audio' || selected?.file_type === 'video') && selectedPlayable) {
      setMediaModalOpen(true);
    }
  };

  const closeMediaModal = () => {
    setMediaModalOpen(false);
  };

  useEffect(() => {
    if (!mediaModalOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeMediaModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mediaModalOpen]);

  const send = async (event) => {
    event.preventDefault();
    if (!selected || !question.trim() || loading) return;
    const userQuestion = question.trim();
    setQuestion('');
    setLoading(true);

    if (!hasAuth) {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: userQuestion },
        {
          role: 'assistant',
          content: 'Please sign in or save your API key in Settings before chatting. The backend is protected, so chat requests need authentication.',
          sources: [],
        },
      ]);
      setLoading(false);
      return;
    }

    if (selectedProcessing || selectedFailed) {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: userQuestion },
        {
          role: 'assistant',
          content: selectedProcessing
            ? 'This file is still processing. I will be able to answer once transcription and indexing are complete.'
            : `This file could not be processed: ${selected.processing_error || 'unknown processing error'}`,
          sources: [],
        },
      ]);
      setLoading(false);
      return;
    }

    setMessages((prev) => [...prev, { role: 'user', content: userQuestion }, { role: 'assistant', content: '', sources: [] }]);

    try {
      await streamQuestion({
        fileId: selected.file_id,
        question: userQuestion,
        onSources: (sources) => {
          setMessages((prev) => prev.map((msg, index) => index === prev.length - 1 ? { ...msg, sources } : msg));
        },
        onToken: (token) => {
          setMessages((prev) => prev.map((msg, index) => index === prev.length - 1 ? { ...msg, content: msg.content + token } : msg));
        },
        onDone: (payload) => {
          if (payload.timestamp !== null && payload.timestamp !== undefined) {
            const start = Number(payload.timestamp) || 0;
            const end = Number(payload.end_time);
            setActiveTimestamp(start);
            setActiveEndTimestamp(Number.isFinite(end) && end > start ? end : null);
          }
          setMessages((prev) => prev.map((msg, index) => (
            index === prev.length - 1
              ? { ...msg, timestamp: payload.timestamp, end_time: payload.end_time }
              : msg
          )));
        },
      });
    } catch (error) {
      const detail = error.status === 401 || error.message?.includes('401')
        ? 'Unauthorized. Please login again or paste the API key in Settings.'
        : error.status === 409 || error.message?.includes('409')
          ? 'This file is still processing. Try again after the transcript and vector index are ready.'
          : error.status === 422 || error.message?.includes('422')
            ? 'This file processing failed. Upload it again so the transcript can be rebuilt.'
            : `Could not stream the answer. ${readApiError(error.message)}`;
      setMessages((prev) => prev.map((msg, index) => index === prev.length - 1 ? { ...msg, content: detail } : msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="page workspace-page" ref={rootRef}>
      <section className="split-shell chat-animate stitch-chat-page">
        <aside className="glass-card side-rail chat-library">
          <div className="chat-library-head">
            <span><Library size={18} /></span>
            <div>
              <h2>Library</h2>
              <p>{documents.length} uploaded files</p>
            </div>
          </div>
          <Link className="btn primary chat-upload-btn" to="/upload"><UploadCloud size={17} /> Upload new</Link>
          <div className="doc-list-compact">
            {documents.map((doc) => (
              <button className={`chat-doc-item ${doc.file_id === selectedId ? 'active' : ''}`} key={doc.file_id} onClick={() => setSelectedId(doc.file_id)} type="button">
                <span className="doc-type-icon"><DocIcon fileType={doc.file_type} /></span>
                <span>
                  <strong>{doc.filename}</strong>
                  <small>{formatDocStatus(doc)}</small>
                </span>
              </button>
            ))}
            {documents.length === 0 && <p className="muted">Upload a PDF, audio clip, or video to start chatting.</p>}
          </div>
        </aside>

        <section className="glass-card chat-panel stitch-chat-panel">
          <div className="chat-hero-row">
            <div>
              <span className="pill"><Sparkles size={14} /> Neural Analysis Active</span>
              <h1>{selected?.filename || 'Choose a workspace file'}</h1>
              <p>Ask a detailed question. For audio and video, Lumina finds the matching transcript segment and gives you a button to play that exact moment.</p>
            </div>
            <div className="chat-file-chip">
              {selected ? <DocIcon fileType={selected.file_type} /> : <FileText size={18} />}
              <span>{selected ? formatType(selected.file_type) : 'No file selected'}</span>
            </div>
          </div>

          {!hasAuth && (
            <div className="auth-warning">
              Chat is protected. <Link to="/login">Login</Link> or <Link to="/settings">save API key</Link>.
            </div>
          )}
          {selectedProcessing && <div className="processing-warning">This file is still processing. Chat unlocks after transcription and indexing finish.</div>}
          {selectedIsLegacyLocalFile && <div className="processing-warning">This is an older local upload record. Re-upload it once to store and play it from MongoDB GridFS.</div>}

          <div className="chat-stream">
            {messages.map((message, index) => (
              <article className={`bubble ${message.role}`} key={index}>
                <strong>{message.role === 'user' ? <><UserRound size={15} /> You</> : <><Bot size={15} /> Lumina</>}</strong>
                <p>{message.content || (loading && index === messages.length - 1 ? 'Thinking...' : '')}</p>
                {message.timestamp !== null && message.timestamp !== undefined && (
                  <button className="answer-moment-btn" type="button" onClick={() => playMoment(message.timestamp, message.end_time)}>
                    <Play size={14} />
                    Play answer moment
                    <span>{formatTime(message.timestamp)}{message.end_time ? ` - ${formatTime(message.end_time)}` : ''}</span>
                  </button>
                )}
                {message.sources?.length > 0 && <small>{message.sources.join(' - ')}</small>}
              </article>
            ))}
          </div>

          <form className="ask-bar" onSubmit={send}>
            <Bot size={18} />
            <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask Lumina anything about this file..." />
            <button className="btn primary icon-only" disabled={loading || !selected || selectedProcessing || selectedFailed} type="submit">
              {loading ? <Loader2 size={18} className="spin" /> : <SendHorizontal size={18} />}
            </button>
          </form>
        </section>

        <aside className="analysis-rail">
          <div className="glass-card media-tabs">
            <div>
              <strong><AudioLines size={16} /> Media</strong>
              <span>{selected?.file_type === 'video' ? 'Video player' : selected?.file_type === 'audio' ? 'Audio player' : 'Document'}</span>
              <Maximize2 size={16} />
            </div>
          </div>
          <MediaPlayer
          fileUrl={selectedPlayable ? selected?.file_url : ''}
          fileType={selected?.file_type}
          timestamp={activeTimestamp}
          endTimestamp={activeEndTimestamp}
          playbackRequestId={playbackRequestId}
          timestamps={keyMoments}
          onTimestamp={playMoment}
          autoPlayOnTimestamp={false}
          />
          {!selectedPlayable && selected?.file_type !== 'pdf' && (
            <div className="glass-card media-unavailable">
              <AudioLines size={22} />
              <h3>{selectedIsLegacyLocalFile ? 'Re-upload for Mongo playback' : 'Media not ready'}</h3>
              <p>{selectedIsLegacyLocalFile ? 'This record points to the removed local uploads folder.' : 'The player appears after the file is saved in MongoDB.'}</p>
            </div>
          )}
          <div className="glass-card moment-panel">
            <div className="moment-panel-header-wrap">
              <div className="moment-panel-head">
                <span><Clock3 size={18} /></span>
                <div>
                  <h2>Key moments</h2>
                  <p>Extracted timestamps for fast playback</p>
                </div>
              </div>
            </div>
            <div className="moment-list-wrap">
              {keyMoments.map((item) => (
                <button className="moment-row" key={item.start_time} onClick={() => playMoment(item.start_time, item.end_time)} type="button">
                  <strong><Play size={13} /> {formatTime(item.start_time)}{item.end_time ? ` - ${formatTime(item.end_time)}` : ''}</strong>
                  <span>{item.topic ? `${item.topic}: ${item.text}` : item.text}</span>
                </button>
              ))}
              {generatingKeyMoments && <p className="muted moment-list-note">Finding AI key moments from the transcript...</p>}
              {!generatingKeyMoments && !keyMoments.length && <p className="muted moment-list-note">AI key moments will appear here after audio/video processing finishes.</p>}
            </div>
          </div>
        </aside>
      </section>

      {mediaModalOpen && selectedPlayable && (selected?.file_type === 'audio' || selected?.file_type === 'video') && (
        <div className="video-modal-backdrop" role="presentation" onMouseDown={closeMediaModal}>
          <section className="video-modal" role="dialog" aria-modal="true" aria-label={`${selected.file_type === 'audio' ? 'Audio' : 'Video'} moment player`} onMouseDown={(event) => event.stopPropagation()}>
            <div className="video-modal-head">
              <div>
                <strong>{selected.filename}</strong>
                <span>
                  Playing from {formatTime(activeTimestamp || 0)}
                  {activeEndTimestamp !== null && activeEndTimestamp !== undefined ? ` - ${formatTime(activeEndTimestamp)}` : ''}
                </span>
              </div>
              <button className="video-modal-close" type="button" aria-label="Close media player" onClick={closeMediaModal}>
                <X size={20} />
              </button>
            </div>
            <MediaPlayer
              fileUrl={selected.file_url}
              fileType={selected.file_type}
              timestamp={activeTimestamp}
              endTimestamp={activeEndTimestamp}
              playbackRequestId={playbackRequestId}
              timestamps={[]}
              onTimestamp={playMoment}
            />
          </section>
        </div>
      )}
    </main>
  );
};

const DocIcon = ({ fileType }) => {
  if (fileType === 'audio') return <FileAudio size={17} />;
  if (fileType === 'video') return <FileVideo size={17} />;
  return <FileText size={17} />;
};

const sortDocuments = (docs) => [...docs].sort((a, b) => {
  const readyScore = (doc) => doc.processing_status === 'ready' || !doc.processing_status ? 1 : 0;
  const playableScore = (doc) => doc.file_url?.startsWith('/api/files/') ? 1 : 0;
  return (
    readyScore(b) - readyScore(a)
    || playableScore(b) - playableScore(a)
    || (b.timestamps?.length || 0) - (a.timestamps?.length || 0)
  );
});

const formatDocStatus = (doc) => {
  if (doc.processing_status === 'processing') return 'Processing transcript';
  if (doc.processing_status === 'failed') return 'Processing failed';
  if (doc.file_url?.startsWith('/uploads/')) return 'Legacy local file';
  return `${formatType(doc.file_type)} - ${formatCount(doc.timestamps?.length, 'moment')}`;
};

const readApiError = (message = '') => {
  try {
    const parsed = JSON.parse(message);
    return parsed.detail || 'Check API key/settings and backend logs.';
  } catch {
    return 'Check API key/settings and backend logs.';
  }
};

const formatType = (fileType) => {
  if (fileType === 'audio') return 'Audio transcript';
  if (fileType === 'video') return 'Video transcript';
  return 'PDF document';
};

const formatCount = (value, label) => `${value || 0} ${label}${value === 1 ? '' : 's'}`;

const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
};

export default ChatPage;
