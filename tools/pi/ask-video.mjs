// Optional local video helper for a video-capable vLLM chat endpoint.
// Sends only to IPv4 loopback, with no remote URLs or redirects.
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';

const [model,file,...words]=process.argv.slice(2);
if (!model || !file) throw Error('Usage: node ask-video.mjs MODEL_ID CLIP.mp4 "What happens?"');
const mime={'.mp4':'video/mp4','.webm':'video/webm'}[extname(file).toLowerCase()];
if (!mime) throw Error('Supply a short MP4 or WebM video.');
const info=await stat(file);
if (!info.isFile() || info.size>24*1024*1024) throw Error('This helper accepts regular files up to 24 MiB. Trim the clip first.');
const port=Number(process.env.VLLM_PORT||8000);
if (!Number.isInteger(port)||port<1||port>65535) throw Error('Invalid VLLM_PORT');
const headers={'Content-Type':'application/json'};
if (process.env.VLLM_API_KEY) headers.Authorization='Bearer '+process.env.VLLM_API_KEY;
const url='data:'+mime+';base64,'+(await readFile(file)).toString('base64');
const res=await fetch('http://127.0.0.1:'+port+'/v1/chat/completions',{
  method:'POST', headers, redirect:'error', signal:AbortSignal.timeout(180000),
  body:JSON.stringify({model,max_tokens:512,messages:[{role:'user',content:[
    {type:'video_url',video_url:{url}},
    {type:'text',text:words.join(' ')||'Describe changes in the scene in order. Mention anything that is hard to see.'}
  ]}]})
});
if (!res.ok) throw Error('Local endpoint returned HTTP '+res.status+'. Check model, video support, input limits, port and authentication.');
const result=await res.json();
const answer=result.choices?.[0]?.message?.content;
if (typeof answer!=='string'||!answer.trim()) throw Error('No text answer returned by local video server.');
console.log(answer);
