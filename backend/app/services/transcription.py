from typing import Dict

whisper_model = None


def _transcribe_with_openai(file_path: str) -> Dict:  # pragma: no cover
    from openai import OpenAI

    from app.core.config import settings

    if not settings.OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not configured")

    client = OpenAI(api_key=settings.OPENAI_API_KEY)
    with open(file_path, "rb") as audio_file:
        transcript = client.audio.transcriptions.create(
            model="whisper-1",
            file=audio_file,
            response_format="verbose_json",
            timestamp_granularities=["segment"],
        )

    segments = getattr(transcript, "segments", None) or []
    timestamps = [
        {
            "topic": segment.get("text", "").strip(),
            "start_time": float(segment.get("start", 0)),
            "end_time": float(segment.get("end", segment.get("start", 0))),
            "text": segment.get("text", "").strip(),
        }
        for segment in segments
    ]
    text = getattr(transcript, "text", "") or " ".join(item["text"] for item in timestamps)
    return {"text": text.strip(), "timestamps": timestamps}


def _transcribe_with_local_whisper(file_path: str) -> Dict:  # pragma: no cover
    global whisper_model

    from faster_whisper import WhisperModel

    if whisper_model is None:
        whisper_model = WhisperModel("small", device="cpu", compute_type="int8")

    segments_raw, _info = whisper_model.transcribe(file_path, beam_size=5)
    full_text = ""
    timestamps = []

    for segment in segments_raw:
        full_text += segment.text + " "
        timestamps.append(
            {
                "topic": segment.text.strip(),
                "start_time": segment.start,
                "end_time": segment.end,
                "text": segment.text.strip(),
            }
        )

    return {"text": full_text.strip(), "timestamps": timestamps}


def transcribe_audio_video(file_path: str) -> Dict:
    try:
        return _transcribe_with_openai(file_path)
    except Exception:
        try:
            return _transcribe_with_local_whisper(file_path)
        except Exception as exc:
            raise ValueError(
                "Transcription failed. Configure OPENAI_API_KEY or install faster-whisper. "
                f"Details: {str(exc)}"
            )
