'use strict';
// For clients that launch a local command. Forward to the same running valley
// as HTTP clients, never open a second save or write logs to stdout.
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const {StdioServerTransport}=require('@modelcontextprotocol/sdk/server/stdio.js');
const {LoggingMessageNotificationSchema}=require('@modelcontextprotocol/sdk/types.js');
const {serverFor}=require('./tools');
const {version}=require('../package.json');

async function main(){
  const port=Number(process.env.PORT||3000),token=process.env.GLENMOSS_MCP_TOKEN;
  const host=process.env.HOST==='::1'?'[::1]':process.env.HOST==='localhost'?'localhost':'127.0.0.1';
  const transport=new StreamableHTTPClientTransport(new URL('http://'+host+':'+port+'/mcp'),{
    requestInit:{redirect:'error',headers:token?{Authorization:'Bearer '+token}:{}}
  });
  const client=new Client({name:'glenmoss-stdio',version});
  const server=serverFor((name,args,{signal,notify})=>{
    // Only opt into progress when the outer client did. Otherwise the valley
    // must still give that client a reply before the usual 60 second timeout.
    const options={signal};
    if(notify&&name==='select_duty'&&args.wait!==false){
      options.resetTimeoutOnProgress=true;
      options.onprogress=progress=>{
        notify(progress).catch(err=>console.error('MCP progress failed:',err.message));
      };
    }
    return client.callTool({name,arguments:args},undefined,options);
  });
  // Background completions arrive on the session stream after the original
  // tool call has closed. Forward them independently of per-call progress.
  client.setNotificationHandler(LoggingMessageNotificationSchema,({params})=>server.sendLoggingMessage(params));
  let closing=false;
  async function close(){
    if(closing)return;
    closing=true;
    // Closing the host can be a restart. Drop the stream and let the
    // visitor reconnect by name. Explicit logout still ends the visit.
    await client.close();
    await server.close();
  }
  await client.connect(transport);
  process.stdin.once('end',close);
  process.stdin.once('close',close);
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,close);
  await server.connect(new StdioServerTransport());
}
main().catch(err=>{
  console.error('Start Glenmoss with npm run mcp and check the port and token.',err.message);
  process.exitCode=1;
});
