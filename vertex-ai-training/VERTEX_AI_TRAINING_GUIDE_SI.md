# 🎯 Google Cloud Vertex AI Fine-Tuning Guide (සිංහලෙන්)
## StudyBloom A/L 2027 Custom AI Model එකක් Train කර App එකට Connect කරන විදිහ

ඔයාගේම A/L 2027 සැලැස්ම, සිංහල උපදෙස්, සහ StudyBloom Tool Calling (`functionCall`) පුහුණු දත්ත වලින් **Google Cloud Vertex AI Supervised Fine-Tuning (SFT)** කරලා, Train වුණු Custom Model Endpoint එක **Web Site** එකටයි **Android App (`StudyBloomAndroid`)** එකටයි connect කරන සම්පූර්ණ පියවර මෙතන තියෙනවා.

---

### 📂 දැනටමත් සාදා ඇති ගොනු (`vertex-ai-training/`)
1. **`generate-dataset.js`** — `plan.js` සහ `study-tools.js` වලින් Dataset එක auto generate කරලා schema validate කරන Node.js script එක.
2. **`train.jsonl`** — Train කරන්න සූදානම්, validated JSONL training උදාහරණ.
3. **`val.jsonl`** — Validation (model accuracy පරීක්ෂා) සඳහා වෙන් කළ JSONL උදාහරණ 30ක්.
4. **`vertex-proxy-worker.js`** — Mobile App / Web Site එකෙන් 1-hour OAuth token refresh කරන්නේ නැතුව permanent විදිහට Vertex AI endpoint එකට කතා කරන්න පුළුවන් zero-dependency Cloud Run Proxy script එක.

> 💡 ඔයා අනාගතයේ `plan.js` වෙනස් කළොත්, මේ command එකෙන් `train.jsonl` / `val.jsonl` අලුතින් generate කරගන්න පුළුවන්:
> ```powershell
> node "d:\SE\Exam Plan\vertex-ai-training\generate-dataset.js"
> ```

---

### පියවර 1: Google Cloud Project & APIs සක්‍රිය කරන්න
1. [Google Cloud Console](https://console.cloud.google.com/) එකට ගිහින් Project එකක් තෝරන්න (හෝ `studybloom-al2027` නමින් අලුත් project එකක් හදන්න).
2. **Billing** සක්‍රිය කරන්න (Vertex AI SFT සඳහා අවශ්‍යයි — අලුත් accounts වලට \$300 free credits ලැබෙනවා).
3. **APIs & Services → Library** වෙත ගිහින් මේ APIs දෙක Enable කරන්න:
   - **Vertex AI API** (`aiplatform.googleapis.com`)
   - **Cloud Storage API** (`storage.googleapis.com`)

---

### පියවර 2: `train.jsonl` සහ `val.jsonl` Google Cloud Storage (GCS) එකට Upload කරන්න
1. Cloud Console එකේ **Cloud Storage → Buckets → Create** ඔබන්න.
   - Name: `studybloom-al2027-training` (unique නමක් දෙන්න)
   - Location type: **Region** → `us-central1`
2. Bucket එක ඇතුළට ගිහින් **Upload files** ඔබලා මේ files දෙක upload කරන්න:
   - `d:\SE\Exam Plan\vertex-ai-training\train.jsonl`
   - `d:\SE\Exam Plan\vertex-ai-training\val.jsonl`
3. Upload වුණාම ඒ files වල **`gs://` URI** දෙක copy කරගන්න:
   - `gs://studybloom-al2027-training/train.jsonl`
   - `gs://studybloom-al2027-training/val.jsonl`

*(CLI (`gcloud`) තියෙනවා නම් එක command එකෙන් upload කරන්නත් පුළුවන්:)*
```bash
gsutil mb -l us-central1 gs://studybloom-al2027-training
gsutil cp train.jsonl val.jsonl gs://studybloom-al2027-training/
```

---

### පියවර 3: Vertex AI Studio එකේ Fine-Tuning Job එක Start කරන්න
1. Cloud Console → **Vertex AI → Vertex AI Studio → Tuning** (හෝ **Generative AI → Tune a model**) වෙත යන්න.
2. **Create Tuned Model** ඔබන්න:
   - **Method:** `Supervised Tuning`
   - **Base Model:** Fine-tuning සඳහා ලැයිස්තුවේ පෙන්වන Gemini base model එකක් තෝරන්න (උදා: `gemini-2.5-flash` හෝ `gemini-2.0-flash` / ඔයාගේ region එකේ SFT support කරන නවතම Flash model එක).
   - **Tuned Model Name:** `studybloom-al2027-coach-v1`
   - **Region:** `us-central1` (bucket එක හදපු region එකම!)
   - **Training dataset (GCS URI):** `gs://studybloom-al2027-training/train.jsonl`
   - **Validation dataset (GCS URI):** `gs://studybloom-al2027-training/val.jsonl`
3. **Hyperparameters:**
   - **Epochs:** `3` හෝ `4`
   - **Learning rate multiplier:** `1` (Default)
   - **Adapter size:** `4` (Default)
4. **Start Tuning** ඔබන්න. සාමාන්‍යයෙන් **විනාඩි 25 – 90** අතර කාලයකින් train වෙලා **Deployed Endpoint** එකක් හැදෙනවා.

---

### පියවර 4: Endpoint ID එක ලබාගෙන `curl` වලින් Test කරන්න
1. **Vertex AI → Online prediction → Endpoints** වෙත ගියාම `studybloom-al2027-coach-v1` Endpoint එක පේනවා.
2. එතනින් copy කරගන්න:
   - **Project ID** (උදා: `studybloom-al2027`)
   - **Region** (උදා: `us-central1`)
   - **Endpoint ID** (උදා: `1234567890123456789`)
3. Local terminal එකේ `curl` වලින් test කරන්න:
   ```bash
   TOKEN=$(gcloud auth print-access-token)
   curl -X POST \
     "https://us-central1-aiplatform.googleapis.com/v1beta1/projects/PROJECT_ID/locations/us-central1/endpoints/ENDPOINT_ID:generateContent" \
     -H "Authorization: Bearer $TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"contents":[{"role":"user","parts":[{"text":"W17 සතියේ මොනවද කරන්න තියෙන පාඩම්?"}]}]}'
   ```

---

### පියවර 5: Train කළ Model එක StudyBloom Web Site & Android App එකට Connect කරන්න

StudyBloom App / Site එකේ **🤖 AI Agent → ⚙️ AI Settings** open කරලා:
- **Provider:** `🎯 Vertex AI Tuned Model` තෝරන්න.

#### ක්‍රමය A: ක්ෂණික Test කිරීමට (Direct Access Token)
- **Vertex Mode:** `Direct Endpoint`
- **Project ID**, **Region** (`us-central1`), **Endpoint ID** දෙන්න.
- `gcloud auth print-access-token` වලින් ලැබෙන token එක paste කරලා **Save** කරන්න.
  *(මේ Google OAuth token එක පැය 1කින් expire වෙනවා — test කරන්න විතරක් හොඳයි.)*

#### ක්‍රමය B: ස්ථිරව App එකේ පාවිච්චි කිරීමට (Recommended — Cloud Run Proxy)
1. Google Cloud **IAM → Service Accounts** වෙත ගිහින් Service Account එකක් හදලා **`Vertex AI User`** role එක දීලා JSON Key එක download කරගන්න.
2. `vertex-ai-training/` folder එකේ තියෙන **`vertex-proxy-worker.js`** Cloud Run (හෝ Node.js server එකක) deploy කරන්න:
   - Environment variables:
     - `PROJECT_ID` = ඔයාගේ Project ID
     - `REGION` = `us-central1`
     - `ENDPOINT_ID` = ඔයාගේ Tuned Endpoint ID
     - `SERVICE_ACCOUNT_JSON` = JSON key එකේ සම්පූර්ණ content එක
     - `PROXY_API_SECRET` = ඔයා කැමති රහස් password එකක් (optional)
3. Deploy වුණාම ලැබෙන `https://...` URL එක StudyBloom **⚙️ AI Settings → Vertex Mode: Proxy URL** එකට දාලා **Save** කරන්න!

*(ඕනෑම වෙලාවක **⚡ Gemini 4 Neon (Interactions API)** ↔ **🎯 Vertex AI Tuned Model** අතර 1-click මාරු කරන්න පුළුවන්!)*

---

### 🔐 ආරක්ෂක උපදෙස්
- Service Account JSON key එක හෝ API keys කවදාවත් **GitHub repo** එකට commit කරන්න එපා.
- StudyBloom App එකේ AI API key සහ Vertex token **Device-only `localStorage`** වල විතරක් save වෙනවා — Firebase Firestore එකටවත් යවන්නේ නැහැ.
