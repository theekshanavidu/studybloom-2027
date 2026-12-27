'use strict';
/**
 * Converts StudyBloom A/L 2027 Vertex AI JSONL dataset (train.jsonl + val.jsonl)
 * into Hugging Face / Unsloth ChatML `messages` JSONL with explicit
 * <tool_call> and <tool_response> blocks so a free open-weights model
 * (e.g. Qwen2.5-3B-Instruct / Qwen2.5-7B-Instruct) learns real Sinhala coaching
 * AND StudyBloom tool-calling on a free Google Colab T4 GPU ($0, no card!).
 *
 * Run: node "d:\SE\Exam Plan\free-ai-training\convert-to-sft.js"
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const VERTEX_DIR = path.join(ROOT, 'vertex-ai-training');
const OUT_FILE = path.join(__dirname, 'sft_train.jsonl');

const TOOL_SPEC = [
  '',
  'Tool Calling Format:',
  'කාලසටහන, නින්ද, Gym, Date Override, Custom Alarm, සති මාරු කිරීම, ලකුණු, වැරදි පොත හෝ Flashcards වෙනස් කිරීමට පහත JSON format එකෙන්ම tool call එකක් දෙන්න:',
  '<tool_call>{"name":"TOOL_NAME","arguments":{...}}</tool_call>',
  'ලබා දී ඇති Tools: replan_missed_work, set_date_schedule_override, update_sleep_and_gym_config, update_weekly_day_schedule, swap_or_customize_week_topics, manage_custom_alarm, update_study_records, manage_study_items, get_study_snapshot, get_roadmap_weeks, search_study_knowledge.'
].join('\n');

function readJsonl(filePath) {
  return fs
    .readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      try {
        return JSON.parse(line);
      } catch (e) {
        throw new Error(`Invalid JSON at ${path.basename(filePath)}:${i + 1}: ${e.message}`);
      }
    });
}

function convertExample(ex, idx) {
  const sysText = (ex.systemInstruction?.parts || [])
    .map(p => p.text || '')
    .join('\n')
    .trim();

  const messages = [{ role: 'system', content: sysText + '\n' + TOOL_SPEC }];

  for (const turn of ex.contents || []) {
    if (turn.role === 'user') {
      const text = (turn.parts || []).map(p => p.text || '').join('\n').trim();
      if (!text) throw new Error(`Example ${idx}: empty user turn`);
      messages.push({ role: 'user', content: text });
    } else if (turn.role === 'model') {
      const outParts = [];
      for (const p of turn.parts || []) {
        if (p.functionCall) {
          outParts.push(
            '<tool_call>' +
              JSON.stringify({ name: p.functionCall.name, arguments: p.functionCall.args || {} }) +
              '</tool_call>'
          );
        } else if (p.text) {
          outParts.push(p.text.trim());
        }
      }
      const content = outParts.join('\n').trim();
      if (!content) throw new Error(`Example ${idx}: empty model turn`);
      messages.push({ role: 'assistant', content });
    } else if (turn.role === 'function') {
      const outParts = [];
      for (const p of turn.parts || []) {
        if (p.functionResponse) {
          outParts.push(
            '<tool_response>' +
              JSON.stringify({ name: p.functionResponse.name, result: p.functionResponse.response || {} }) +
              '</tool_response>'
          );
        }
      }
      const content = outParts.join('\n').trim();
      if (!content) throw new Error(`Example ${idx}: empty function turn`);
      messages.push({ role: 'user', content });
    } else {
      throw new Error(`Example ${idx}: unsupported role ${turn.role}`);
    }
  }

  return { messages };
}

function validateSftLine(obj, lineNo) {
  const raw = JSON.stringify(obj);
  if (/[\r\n]/.test(raw)) throw new Error(`sft_train.jsonl:${lineNo} contains embedded newline`);
  if (/boyfriend/i.test(raw)) throw new Error(`sft_train.jsonl:${lineNo} contains forbidden word`);
  if (!Array.isArray(obj.messages) || obj.messages.length < 3) {
    throw new Error(`sft_train.jsonl:${lineNo} messages array too short`);
  }
  if (obj.messages[0].role !== 'system') {
    throw new Error(`sft_train.jsonl:${lineNo} must begin with system message`);
  }
  if (obj.messages[obj.messages.length - 1].role !== 'assistant') {
    throw new Error(`sft_train.jsonl:${lineNo} must end with assistant message`);
  }
  for (const m of obj.messages) {
    if (!['system', 'user', 'assistant'].includes(m.role)) {
      throw new Error(`sft_train.jsonl:${lineNo} bad role ${m.role}`);
    }
    if (typeof m.content !== 'string' || !m.content.trim()) {
      throw new Error(`sft_train.jsonl:${lineNo} empty content`);
    }
  }
  return raw;
}

const trainExamples = readJsonl(path.join(VERTEX_DIR, 'train.jsonl'));
const valExamples = readJsonl(path.join(VERTEX_DIR, 'val.jsonl'));
const combined = [...trainExamples, ...valExamples];

const lines = combined.map((ex, i) => {
  const sft = convertExample(ex, i + 1);
  return validateSftLine(sft, i + 1);
});

fs.writeFileSync(OUT_FILE, lines.join('\n') + '\n', 'utf8');
console.log(
  `Converted & validated ${lines.length} examples (train: ${trainExamples.length} + val: ${valExamples.length}) -> ${OUT_FILE} with 0 errors!`
);
