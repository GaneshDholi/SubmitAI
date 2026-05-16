import React, { useEffect, useState } from 'react';
import { FileText, Loader2, Sparkles } from 'lucide-react';
import { getSummary } from '../services/api';

const Summary = ({ fileId }) => {
  const [summary, setSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setSummary('');
    setError('');
  }, [fileId]);

  const fetchSummary = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getSummary(fileId);
      setSummary(result.summary);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to generate summary.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="summary-box">
      <div className="dashboard-header" style={{ marginBottom: 0 }}>
        <div>
          <div className="doc-title">
            <FileText size={20} />
            Summary
          </div>
          <p className="muted" style={{ margin: '0.35rem 0 0' }}>
            Generate a concise overview of the selected file.
          </p>
        </div>
        <button className="btn primary" type="button" onClick={fetchSummary} disabled={loading}>
          {loading ? <Loader2 size={17} /> : <Sparkles size={17} />}
          {loading ? 'Generating' : 'Generate'}
        </button>
      </div>
      {error && <p className="status-error">{error}</p>}
      {summary ? (
        <div className="summary-content">{summary}</div>
      ) : (
        <p className="empty">No summary yet.</p>
      )}
    </section>
  );
};

export default Summary;
