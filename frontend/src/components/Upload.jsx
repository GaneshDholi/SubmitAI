import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { FileAudio, FileText, FileVideo, Loader2, UploadCloud } from 'lucide-react';
import { getUploadErrorMessage, MAX_UPLOAD_SIZE_BYTES, MAX_UPLOAD_SIZE_LABEL, uploadFile } from '../services/api';

const acceptByType = {
  all: {
    'application/pdf': ['.pdf'],
    'audio/*': ['.mp3', '.wav', '.m4a'],
    'video/*': ['.mp4', '.mov', '.avi', '.mkv'],
  },
  pdf: { 'application/pdf': ['.pdf'] },
  audio: { 'audio/*': ['.mp3', '.wav', '.m4a'] },
  video: { 'video/*': ['.mp4', '.mov', '.avi', '.mkv'] },
};

const labelsByType = {
  all: 'Upload one PDF, audio file, or video file',
  pdf: 'Upload one PDF document',
  audio: 'Upload one audio clip',
  video: 'Upload one video file',
};

const Upload = ({ onUploadSuccess, fileTypeFilter = 'all' }) => {
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');

  const onDrop = useCallback(async (acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file) return;

    setUploading(true);
    setUploadProgress(0);
    setError('');

    try {
      const result = await uploadFile(file, setUploadProgress);
      onUploadSuccess(result);
    } catch (err) {
      setError(getUploadErrorMessage(err));
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }, [onUploadSuccess]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    onDropRejected: (rejections) => {
      const tooLarge = rejections.some(({ errors }) => errors.some((error) => error.code === 'file-too-large'));
      setError(
        tooLarge
          ? `File is too large. Maximum upload size is ${MAX_UPLOAD_SIZE_LABEL}.`
          : `Unsupported file type for this filter. Choose ${fileTypeFilter === 'all' ? 'a PDF, audio file, or video file' : `a ${fileTypeFilter} file`}.`
      );
    },
    accept: acceptByType[fileTypeFilter] || acceptByType.all,
    maxSize: MAX_UPLOAD_SIZE_BYTES,
    maxFiles: 1,
    multiple: false,
  });

  return (
    <div>
      <div {...getRootProps()} className={`upload-zone ${isDragActive ? 'active' : ''} ${uploading ? 'uploading' : ''}`}>
        <input {...getInputProps()} />
        <div>
          <div className="upload-orbit upload-orbit-small" aria-hidden="true">
            <span className="orbit-ring" />
            <span className="orbit-core">
              {uploading ? <Loader2 size={26} className="spin" /> : <UploadCloud size={28} />}
            </span>
            <span className="orbit-file orbit-file-one"><FileText size={20} /></span>
            <span className="orbit-file orbit-file-two"><FileAudio size={20} /></span>
            <span className="orbit-file orbit-file-three"><FileVideo size={20} /></span>
          </div>
          <h2>{uploading ? uploadProgress < 100 ? `Uploading ${uploadProgress}%` : 'Analyzing file...' : 'Drop a file to analyze'}</h2>
          <p className="muted">
            {isDragActive
              ? 'Release it here and SubmitAI will start reading.'
              : `${labelsByType[fileTypeFilter] || labelsByType.all} up to ${MAX_UPLOAD_SIZE_LABEL}. Media files are transcribed for timestamp Q&A.`}
          </p>
          {uploading && (
            <div className="upload-progress" aria-label="Upload progress">
              <span style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
          <div className="badge-row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
            {(fileTypeFilter === 'all' || fileTypeFilter === 'pdf') && <span className="badge"><FileText size={13} /> PDF</span>}
            {(fileTypeFilter === 'all' || fileTypeFilter === 'audio') && <span className="badge"><FileAudio size={13} /> MP3/WAV</span>}
            {(fileTypeFilter === 'all' || fileTypeFilter === 'video') && <span className="badge"><FileVideo size={13} /> MP4/MOV</span>}
          </div>
        </div>
      </div>
      {error && <p className="status-error">{error}</p>}
    </div>
  );
};

export default Upload;
