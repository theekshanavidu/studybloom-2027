# 🆓 \$0 · Card නැතුවම StudyBloom AI Model එක Train කරන සම්පූර්ණ Guide (සිංහලෙන්)

Google Cloud Console එකේ තාවකාලික **\$50 card hold** එකක් නැතුව, Debit/Credit Card එකක්වත් දාන්නේ නැතුව, **100%ක් නොමිලේ** ඔයාගේම `train` කරපු StudyBloom A/L 2027 AI Model එකක් හදලා **24/7 API Endpoint** එකක් ගන්න සම්පූර්ණ පියවර මෙතන තියෙනවා!

- **Training (Free T4 GPU):** Google Colab (**\$0 · Card එපා**)
- **Model Storage + 24/7 API Hosting (2 vCPU · 16 GB RAM):** Hugging Face (**\$0 · Card එපා**)
- **Trained Dataset:** **`sft_train.jsonl`** (`196` examples — සති 31 සැලැස්ම, 6h නින්ද, උදේ 6:00 Gym, `Theekshana` / `Ashinsha` rules, tool-calling `<tool_call>` format, error log / flashcards / 1-3-7-21 revision, සහ සිංහල විෂය උපදෙස්!)

---

### 📂 මේ folder එකේ (`free-ai-training/`) තියෙන files
1. **`convert-to-sft.js`** — `vertex-ai-training/train.jsonl` + `val.jsonl` → `sft_train.jsonl` බවට convert & validate කරන script එක.
2. **`sft_train.jsonl`** — Colab එකට upload කරන **196 validated training examples**.
3. **`StudyBloom_Colab_Free_Train.ipynb`** — Google Colab Free T4 GPU එකේ 1-click run කරන්න හදපු ready-to-run LoRA Fine-Tuning notebook එක.
4. **`hf-space-server/`** (`requirements.txt`, `app.py`, `README.md`) — Train වුණු GGUF model එක නොමිලේ 24/7 Chat UI + API endpoint (`/v1/chat/completions`) එකක් විදිහට host කරන Hugging Face **Gradio** Space files 3.

---

### පියවර 1: නොමිලේ Hugging Face Account එකක් සහ Write Token එකක් ගන්න (~විනාඩි 2)
1. https://huggingface.co/ වෙත ගිහින් නොමිලේ account එකක් හදන්න (Card අහන්නේ නෑ).
2. Login වුණාට පස්සේ https://huggingface.co/settings/tokens වෙත ගිහින් **+ Create new token** ඔබන්න.
   - **Token type:** `Write` (හෝ `Fine-grained` නම් Repository Write permissions දෙන්න)
   - **Name:** `studybloom-colab`
3. හැදෙන `hf_...` token එක copy කරගෙන ආරක්ෂිතව තියාගන්න.

---

### පියවර 2: Google Colab Free T4 GPU එකේ AI Model එක Train කරන්න (~විනාඩි 10–15)
1. https://colab.research.google.com/ වෙත යන්න (Google account එකෙන් login වෙන්න — Card අහන්නේ නෑ).
2. **File → Upload notebook** ඔබලා මේ file එක upload කරන්න:
   - `d:\SE\Exam Plan\free-ai-training\StudyBloom_Colab_Free_Train.ipynb`
3. උඩ menu එකෙන් **Runtime → Change runtime type** ගිහින් **Hardware accelerator → `T4 GPU`** තෝරලා **Save** ඔබන්න.
4. **Runtime → Run all** ඔබන්න:
   - **Cell 1:** Unsloth install වෙනවා (~විනාඩි 1–2).
   - **Cell 2:** **`Choose Files`** button එක ආවම `d:\SE\Exam Plan\free-ai-training\sft_train.jsonl` තෝරලා upload කරන්න!
   - **Cell 3:** ඇත්තටම **Supervised Fine-Tuning (3 Epochs)** run වෙනවා (~විනාඩි 3–5).
   - **Cell 4:** Train වුණු AI එක සිංහලෙන් Live Test වෙලා `<tool_call>` සහ W17 පාඩම් පිළිතුරු print වෙනවා.
   - **Cell 5:** ඔයාගේ **Hugging Face Username** එකයි **`hf_...` Write Token** එකයි paste කරලා Enter ඔබන්න.
     - ඒකෙන් ඔයාගේ Trained Model එක **`https://huggingface.co/<username>/studybloom-al2027-lora`** සහ **`https://huggingface.co/<username>/studybloom-al2027-gguf`** (`Q4_K_M`) විදිහට auto upload වෙනවා!

> 💡 **හදිස්සියේ Default `3B` වෙනුවට තවත් smart `7B` model එකක් train කරන්න ඕන නම්** Cell 2 ඇතුළේ `# BASE_MODEL = 'unsloth/Qwen2.5-7B-Instruct-bnb-4bit'` line එක uncomment කරන්න (T4 GPU එකේ free වැඩ කරනවා).

---

### පියවර 3: Train කළ Model එක නොමිලේ Hugging Face Space API එකක් විදිහට Host කරන්න (~විනාඩි 5)
1. https://huggingface.co/new-space වෙත යන්න:
   - **Space name:** `studybloom-ai`
   - **SDK:** **`Gradio`** → `Blank` *(Docker දැන් Paid නිසා **Gradio** තෝරන්න!)*
   - **Hardware:** **`CPU Basic`** (**\$0 · Free · Card එපා!** — `CPU Basic` click කරන්න බැරිනම් `ZeroGPU Free` දාලා **Create Space** ඔබන්න)
   - **Visibility:** Public (හෝ Private — Private නම් `HF_TOKEN` secret එකත් දාන්න)
   - **Create Space** ඔබන්න.
2. Space එකේ **Files → + Add file → Upload files** ගිහින් මේ folder එකේ files 3ම upload කරන්න (කලින් තියෙන `README.md` replace කරන්න):
   - `d:\SE\Exam Plan\free-ai-training\hf-space-server\requirements.txt`
   - `d:\SE\Exam Plan\free-ai-training\hf-space-server\app.py`
   - `d:\SE\Exam Plan\free-ai-training\hf-space-server\README.md`
3. Space එකේ **Settings → Variables and secrets**:
   - **New variable:** Name = `HF_REPO_ID`, Value = `<your-hf-username>/studybloom-al2027-gguf`
   - *(Optional)* **New secret:** Name = `APP_SECRET`, Value = ඔයා කැමති password එකක් (App එකේ API security සඳහා).
   - *(Model repo Private නම්)* **New secret:** Name = `HF_TOKEN`, Value = ඔයාගේ `hf_...` token එක.
4. Build වෙලා **Running** වැටුණාම ඔයාටම වෙන්වුණු **Live Free API URL** එකක් ලැබෙනවා:
   ```
   https://<your-hf-username>-studybloom-ai.hf.space/v1/chat/completions
   ```
5. Browser එකෙන් `https://<your-hf-username>-studybloom-ai.hf.space/health` ගිහින් `"ready": true` කියලා පේනවද check කරගන්න (මුල් පාර model download වෙන්න විනාඩි 1–2ක් යන්න පුළුවන්!).

> **සටහන:** Free HF Space එක පැය 48ක් කිසිම request එකක් නැති වුණොත් sleep වෙනවා — ඊළඟ message එකේදී auto wake වෙනවා (~තත්පර 20–40).

---

### පියවර 4: StudyBloom App එකටයි Site එකටයි Connect කිරීම
Step 3 ඉවර වෙලා ඔයාගේ **`https://<your-hf-username>-studybloom-ai.hf.space/v1/chat/completions`** URL එක (සහ `APP_SECRET` දැම්මා නම් ඒක තියෙන බව) මෙතන මට කියලා:
- **(A)** AI Agent කාලසටහන / Alarm වෙනස් කරද්දී **Confirm කරන්න අහන්නද?**
- **(B)** නැත්නම් **Auto වෙනස් කරලා "Undo" button** එකක් පෙන්වන්නද?

කිව්ව ගමන් මම **App එකටයි Site එකටයි** ඔයාගේ Train කරපු AI Model එක (100% Firebase-driven Alarms & Notifications එක්කම!) connect කරලා දෙන්නම්!
