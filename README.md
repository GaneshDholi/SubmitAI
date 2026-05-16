# SubmitAI

AI-powered document and multimedia Q&A app for the SDE-1 programming assignment.

SubmitAI lets users upload PDFs, audio, and video files, then ask contextual questions, generate summaries, view transcript timestamps, and play media from the relevant answer moment.

## Tech Stack

- Backend: FastAPI, PyMuPDF, OpenAI Whisper/Responses API with Gemini fallback support, MongoDB with local memory fallback for development
- LLM providers: Groq API first, OpenAI fallback, Gemini fallback
- Frontend: React, GSAP ScrollTrigger, lucide-react, react-dropzone, Axios, streaming fetch
- Infrastructure: Docker, Docker Compose, GitHub Actions CI, Redis-ready cache/rate limit

## Features

- Upload PDF, MP3, WAV, M4A, MP4, MOV, AVI, and MKV files
- Extract PDF text with PyMuPDF
- Transcribe audio/video with OpenAI Whisper when `OPENAI_API_KEY` is configured
- Ask questions about extracted content
- Generate summaries
- Return timestamps for media answers and jump the player to that moment
- Store file metadata, extracted text, and timestamps in MongoDB
- Semantic document retrieval with FAISS when installed, plus a Python vector fallback
- Real-time streaming chat endpoint
- API-key protected backend mode
- Redis-backed caching and rate limiting when `REDIS_URL` is configured
- Bright responsive multi-page UI with GSAP entrance and scroll animations

## Environment

Create `backend/.env`:

```env
OPENAI_API_KEY=your_openai_key
GEMINI_API_KEY=optional_gemini_key
GROQ_API_KEY=your_groq_key
GROQ_MODEL=llama-3.3-70b-versatile
MONGODB_URL=mongodb://localhost:27017
DB_NAME=submitai
UPLOAD_DIR=uploads
STORAGE_PROVIDER=gridfs
# To store uploads in ImageKit instead of MongoDB GridFS:
# STORAGE_PROVIDER=imagekit
# IMAGEKIT_PUBLIC_KEY=your_imagekit_public_key
# IMAGEKIT_PRIVATE_KEY=your_imagekit_private_key
# IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_imagekit_id
# IMAGEKIT_FOLDER=/submitai
FRONTEND_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
API_KEYS=optional_frontend_or_client_key
REDIS_URL=redis://localhost:6379/0
RATE_LIMIT_PER_MINUTE=60
```

PDF Q&A and summaries can still run without an LLM key using the extractive fallback. For best results, add `GROQ_API_KEY`. Audio/video transcription requires `OPENAI_API_KEY` or a local `faster-whisper` installation.

If `API_KEYS` is set, frontend requests must send `X-API-Key`. Paste that value in the app's Settings page.

## Run Locally

Backend:

```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm install
npm start
```

Open `http://localhost:3000`.

## Docker Compose

```bash
docker compose up --build
```

Services:

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- Swagger docs: `http://localhost:8000/docs`
- MongoDB: `localhost:27017`

The frontend container serves a production React build through Nginx and proxies `/api` to the backend container.

## Production Deployment

Recommended simple deployment target: an Ubuntu VPS/VM on AWS EC2, GCP Compute Engine, Azure VM, DigitalOcean, Render private Docker host, etc.

### 1. Prepare the server

Install Docker and clone the repo:

```bash
git clone <your-repo-url> SubmitAI
cd SubmitAI
cp .env.deploy.example .env.deploy
cp backend/.env.example backend/.env
```

Edit `.env.deploy`:

```env
COMPOSE_PROJECT_NAME=submitai
HTTP_PORT=80
DB_NAME=submitai
FRONTEND_ORIGINS=https://your-domain.com
```

Edit `backend/.env` and add your real secrets:

```env
GROQ_API_KEY=your_groq_key
OPENAI_API_KEY=your_openai_key
JWT_SECRET=use-a-long-random-production-secret
API_KEYS=optional-api-key
```

### 2. Start production containers

```bash
docker compose --env-file .env.deploy -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.deploy -f docker-compose.prod.yml ps
```

Open your server IP or domain in the browser. Health check:

```bash
curl http://your-domain.com/health
```

### 3. Optional GitHub Actions deploy

The repo includes `.github/workflows/deploy.yml`. Add these GitHub repository secrets:

- `DEPLOY_HOST`: server IP or hostname
- `DEPLOY_USER`: SSH user, for example `ubuntu`
- `DEPLOY_SSH_KEY`: private SSH key that can access the server
- `DEPLOY_APP_DIR`: absolute repo path on the server, for example `/home/ubuntu/SubmitAI`

On the server, make sure `.env.deploy` and `backend/.env` already exist. Then run the **Deploy** workflow from GitHub Actions.

For HTTPS, put Cloudflare, an AWS/GCP/Azure load balancer, or a host-level Nginx/Caddy reverse proxy in front of port `80`.

## API

- `POST /api/upload` multipart form-data field `file`
- `POST /api/chat` JSON `{ "file_id": "...", "question": "..." }`
- `POST /api/chat/stream` server-sent event stream for real-time answers
- `POST /api/summary` JSON `{ "file_id": "..." }`
- `GET /api/documents`
- `DELETE /api/documents/{file_id}`
- `GET /health`

## Testing

```bash
cd backend
pytest --cov=app --cov-report=term-missing --cov-fail-under=95
```

```bash
cd frontend
npm run build
```

## Assignment Coverage

- Full-stack React + FastAPI app
- PDF/audio/video upload interface
- AI chatbot over uploaded content
- Summaries
- Audio/video timestamps
- Play button for answer timestamp
- MongoDB persistence
- Groq-powered answers
- Vector retrieval
- Streaming chat
- API-key authentication
- Redis-ready cache and rate limit
- Dockerfile and Docker Compose
- GitHub Actions CI with coverage gate
