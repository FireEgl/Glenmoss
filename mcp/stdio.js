'use strict';
// For clients that launch a local command. Forward to the same running valley
// as HTTP clients, never open a second save or write logs to stdout.
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js');
const {serverFor}=require('./tools');
const {version}=require('../package.json');

async function main(){
  const port=Number(process.env.PORT||3000),token=process.env.GLENMOSS_MCP_TOKEN;
  const host=process.env.HOST==='::1'?'[::1]':process.env.HOST==='localhost'?'localhost':'127.0.0.1';
  const transport=new StreamableHTTPClientTransport(new URL('http://'+host+':'+port+'/mcp'),{
    requestInit:{redirect:'error',headers:token?{Authorization:'Bearer '+token}:{}}
  });
  const client=new Client({name:'glenmoss-stdio',version});
  const server=serverFor((name,args)=>client.callTool({name,arguments:args}));
  let closing=false;
  async function close(){
    if(closing)return;
    closing=true;
    try{await transport.terminateSession()}catch{} // The valley may already be closed.
    await client.close();
    await server.close();
  }
  await client.connect(transport);
  process.stdin.once('end',close);
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,close);
  await server.connect(new StdioServerTransport());
}
main().catch(err=>{
  console.error('Start Glenmoss with npm run mcp and check the port and token.',err.message);
  process.exitCode=1;
});
