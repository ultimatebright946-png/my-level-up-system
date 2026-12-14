import assert from 'node:assert/strict';
import {aiReply,clearAIHistory} from './src/ai.js';

process.env.AI_ENABLED='true';
process.env.AI_TIMEOUT_MS='1000';
process.env.OPENROUTER_API_KEY='router-test';
process.env.OPENAI_API_KEY='openai-test';
process.env.GROQ_API_KEY='';
process.env.GEMINI_API_KEY='';

const calls=[];
globalThis.fetch=async (url,options)=>{
  calls.push(String(url));
  if(String(url).includes('openrouter'))return new Response(JSON.stringify({error:{message:'rate limited'}}),{status:429});
  return new Response(JSON.stringify({choices:[{message:{content:'Hello from OpenAI fallback.'}}]}),{status:200});
};
const answer=await aiReply('test-chat','Hunter','Hello Architect');
assert.equal(answer,'Hello from OpenAI fallback.');
assert.equal(calls.length,2);
assert.match(calls[0],/openrouter/);
assert.match(calls[1],/api\.openai\.com/);
clearAIHistory('test-chat');

process.env.OPENAI_API_KEY='';
process.env.OPENROUTER_API_KEY='';
process.env.GEMINI_API_KEY='gemini-test';
calls.length=0;
globalThis.fetch=async url=>{
  calls.push(String(url));
  return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'Hello from Gemini.'}]}}]}),{status:200});
};
assert.equal(await aiReply('gemini-chat','Hunter','Hi'),'Hello from Gemini.');
assert.match(calls[0],/generativelanguage\.googleapis\.com/);

process.env.OPENROUTER_API_KEY='router-test';
process.env.OPENAI_API_KEY='openai-test';
process.env.GROQ_API_KEY='groq-test';
process.env.GEMINI_API_KEY='gemini-test';
calls.length=0;
globalThis.fetch=async url=>{
  calls.push(String(url));
  if(String(url).includes('groq.com'))return new Response(JSON.stringify({choices:[{message:{content:'Hello from Groq fallback.'}}]}),{status:200});
  return new Response(JSON.stringify({error:{message:'provider unavailable'}}),{status:503});
};
assert.equal(await aiReply('groq-chat','Hunter','Test Groq fallback'),'Hello from Groq fallback.');
assert.equal(calls.length,3);
assert.match(calls[0],/openrouter/);
assert.match(calls[1],/api\.openai\.com/);
assert.match(calls[2],/groq\.com/);

console.log('AI provider fallback tests passed');
