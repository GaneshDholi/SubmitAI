import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock3, Headphones, Pause, Play, PlayCircle, Video } from 'lucide-react';
import { absolutizeFileUrl } from '../services/api';

const MediaPlayer = ({
  fileUrl,
  fileType,
  timestamp,
  endTimestamp,
  playbackRequestId = 0,
  timestamps = [],
  onTimestamp,
  autoPlayOnTimestamp = true,
}) => {
  const mediaRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const isMedia = fileType === 'audio' || fileType === 'video';
  const source = useMemo(() => absolutizeFileUrl(fileUrl), [fileUrl]);
  const clipStart = timestamp !== null && timestamp !== undefined ? Number(timestamp) || 0 : 0;
  const clipEnd = endTimestamp !== null && endTimestamp !== undefined ? Number(endTimestamp) : null;
  const hasClipRange = Number.isFinite(clipEnd) && clipEnd > clipStart;
  const displayTime = hasClipRange ? Math.max(0, currentTime - clipStart) : currentTime;
  const displayDuration = hasClipRange ? clipEnd - clipStart : duration;
  const progressValue = hasClipRange
    ? Math.min(displayTime, displayDuration)
    : Math.min(currentTime, duration || currentTime);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return undefined;

    const updateTime = () => {
      const nextTime = media.currentTime || 0;
      setCurrentTime(nextTime);
      if (hasClipRange && nextTime >= clipEnd) {
        media.pause();
      }
    };
    const updateDuration = () => setDuration(Number.isFinite(media.duration) ? media.duration : 0);
    const handlePlay = () => setPlaying(true);
    const handlePause = () => setPlaying(false);

    media.addEventListener('timeupdate', updateTime);
    media.addEventListener('loadedmetadata', updateDuration);
    media.addEventListener('durationchange', updateDuration);
    media.addEventListener('play', handlePlay);
    media.addEventListener('pause', handlePause);

    updateDuration();
    updateTime();

    return () => {
      media.removeEventListener('timeupdate', updateTime);
      media.removeEventListener('loadedmetadata', updateDuration);
      media.removeEventListener('durationchange', updateDuration);
      media.removeEventListener('play', handlePlay);
      media.removeEventListener('pause', handlePause);
    };
  }, [source, hasClipRange, clipEnd]);

  useEffect(() => {
    if (autoPlayOnTimestamp && timestamp !== null && timestamp !== undefined && mediaRef.current) {
      mediaRef.current.currentTime = timestamp;
      mediaRef.current.play().catch(() => {});
    }
  }, [autoPlayOnTimestamp, timestamp, playbackRequestId]);

  if (!isMedia || !fileUrl) return null;

  const togglePlayback = () => {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused) media.play().catch(() => {});
    else media.pause();
  };

  const seek = (event) => {
    const media = mediaRef.current;
    if (!media) return;
    const nextTime = hasClipRange ? clipStart + Number(event.target.value) : Number(event.target.value);
    media.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  return (
    <section className="media-panel">
      <div className="doc-title">
        {fileType === 'audio' ? <Headphones size={20} /> : <Video size={20} />}
        <span>{fileType === 'audio' ? 'Audio player' : 'Video player'}</span>
      </div>

      {fileType === 'audio' ? (
        <div className="custom-audio-player">
          <audio ref={mediaRef} src={source} preload="metadata" />
          <button className="audio-play-button" type="button" onClick={togglePlayback}>
            {playing ? <Pause size={22} /> : <Play size={22} />}
          </button>
          <div className="audio-progress-wrap">
            <div className="audio-time-row">
              <span>{formatTime(displayTime)}</span>
              <span>{displayDuration ? formatTime(displayDuration) : '--:--'}</span>
            </div>
            <input
              aria-label="Audio progress"
              max={displayDuration || 0}
              min="0"
              onChange={seek}
              step="0.1"
              type="range"
              value={progressValue}
            />
          </div>
        </div>
      ) : (
        <video ref={mediaRef} controls preload="metadata" src={source} />
      )}

      {timestamp !== null && timestamp !== undefined && (
        <p className="active-playback-note">
          <PlayCircle size={15} />
          Playing from {formatTime(timestamp)}
          {endTimestamp !== null && endTimestamp !== undefined ? ` - ${formatTime(endTimestamp)}` : ''}
        </p>
      )}

      {timestamps.length > 0 && (
        <div className="timestamp-list">
          {timestamps.slice(0, 12).map((item, index) => (
            <button
              className="timestamp-item"
              type="button"
              key={`${item.start_time}-${index}`}
              onClick={() => onTimestamp(item.start_time, item.end_time)}
            >
              <strong>
                <Clock3 size={13} />
                {formatTime(item.start_time)}
              </strong>
              <span>{item.topic ? `${item.topic}: ${item.text}` : item.text}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

const formatTime = (seconds = 0) => {
  const totalSeconds = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(totalSeconds / 60);
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
};

export default MediaPlayer;
