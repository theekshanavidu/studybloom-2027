---
title: StudyBloom AL 2027 AI
emoji: 🌸
colorFrom: purple
colorTo: indigo
sdk: gradio
sdk_version: 5.9.1
app_file: app.py
pinned: false
---

# StudyBloom A/L 2027 Trained AI API

Free Gradio + FastAPI server hosting your fine-tuned `Q4_K_M` GGUF model on Hugging Face Spaces (`CPU Basic · Free`).

- **Live Chat UI:** `/`
- **Health Check:** `/health`
- **OpenAI-compatible API:** `POST /v1/chat/completions`

## Space Variables / Secrets
- **Variable `HF_REPO_ID`**: `<your-hf-username>/studybloom-al2027-gguf`
- **Secret `HF_TOKEN`** *(only if repo is private)*: your Hugging Face read token
- **Secret `APP_SECRET`** *(optional)*: bearer password for `/v1/chat/completions`
