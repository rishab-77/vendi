import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const emit = message => console.log(JSON.stringify(message));
const file = join(process.env.WORKSPACE_DIR, 'index.html');
const tool = name => emit({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input: { file_path: file } }] } });
tool('Read');
const source = await readFile(file, 'utf8');
const heading = /<h1>([^<>]*)<\/h1>/g;
const matches = [...source.matchAll(heading)];
if (matches.length !== 1) throw new Error('Expected exactly one plain h1 in the fixture');
const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
  signal: AbortSignal.timeout(60000),
  body: JSON.stringify({
    systemInstruction: { parts: [{ text: process.env.SYSTEM_PROMPT_APPEND + '\nReturn only the requested new heading as plain text.' }] },
    contents: [{ parts: [{ text: 'Current heading: ' + matches[0][1] + '\nRequest: ' + process.argv[2] }] }],
    generationConfig: { maxOutputTokens: 512 }
  })
});
if (!response.ok) throw new Error('Gemini returned HTTP ' + response.status + '. Check model access and free quota in AI Studio.');
const data = await response.json();
const text = data.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? '').join('').trim();
if (!text || text.length > 120 || /[<>\r\n]/.test(text)) throw new Error('Invalid heading from Gemini');
const escaped = text.replaceAll('&', '&amp;');
tool('Edit');
await writeFile(file, source.replace(heading, () => '<h1>' + escaped + '</h1>'));
emit({ type: 'result', subtype: 'success', result: 'Updated the heading.' });
