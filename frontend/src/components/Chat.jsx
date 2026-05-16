import React, { useEffect, useRef, useState } from 'react';
import { Bot, PlayCircle, SendHorizontal, UserRound } from 'lucide-react';
import { askQuestion } from '../services/api';

const Chat = ({ fileId, fileType, onTimestamp }) => {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Ask a question about the selected file. For audio and video, I can return a playable timestamp.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    setMessages([
      {
        role: 'assistant',
        content: 'New file selected. Ask anything about its extracted content.',
      },
    ]);
  }, [fileId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (event) => {
    event?.preventDefault();
    const question = input.trim();
    if (!question || loading) return;

    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setInput('');
    setLoading(true);

    try {
      const result = await askQuestion(fileId, question);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: result.answer,
          timestamp: result.timestamp,
          endTime: result.end_time,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err.response?.data?.detail || 'Could not answer this question yet.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="chat-shell">
      <div className="chat-header">
        <div className="doc-title">
          <Bot size={20} />
          Context chat
        </div>
        <span className="badge">{fileType === 'pdf' ? 'Document Q&A' : 'Media Q&A'}</span>
      </div>

      <div className="messages">
        {messages.map((message, index) => (
          <div className={`message ${message.role}`} key={`${message.role}-${index}`}>
            <div className="doc-title" style={{ marginBottom: '0.35rem' }}>
              {message.role === 'user' ? <UserRound size={16} /> : <Bot size={16} />}
              {message.role === 'user' ? 'You' : 'SubmitAI'}
            </div>
            <div>{message.content}</div>
            {message.timestamp !== null && message.timestamp !== undefined && (
              <button
                className="btn primary"
                type="button"
                style={{ marginTop: '0.7rem' }}
                onClick={() => onTimestamp(message.timestamp)}
              >
                <PlayCircle size={17} />
                Play at {formatTime(message.timestamp)}
              </button>
            )}
          </div>
        ))}
        {loading && (
          <div className="message assistant">
            <div className="doc-title">
              <Bot size={16} />
              Thinking through the context...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form className="chat-form" onSubmit={sendMessage}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask about a clause, topic, speaker, or moment..."
          disabled={loading}
        />
        <button className="btn primary" type="submit" disabled={loading}>
          <SendHorizontal size={18} />
          Send
        </button>
      </form>
    </section>
  );
};

const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
};

export default Chat;
