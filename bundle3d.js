// Separate from the 2D release. The study works over file:// without
// loaders, a CDN, local storage or a running game server.
const {readFileSync,writeFileSync}=require('node:fs');
const {resolve}=require('node:path');
const read=(path,encoding='utf8')=>readFileSync(resolve(__dirname,path),encoding);

function bundle(){
  const licenses=['three','highlands'].map(id=>read('assets/'+id+'-LICENSE.txt')).join('\n');
  return read('village-3d.html')
    .replace('<head>',()=>'<head>\n<!--\n'+licenses+'-->')
    .replace(/<link rel="stylesheet" href="([^"]+)">/,(_,url)=>'<style>\n'+read(url)+'</style>')
    .replace('src="assets/highlands.webp"',()=>'src="data:image/webp;base64,'+read('assets/highlands.webp','base64')+'"')
    .replace(/<script src="([^"]+)"><\/script>/g,(_,url)=>'<script>\n'+read(url).replace(/<\/script/gi,'<\\/script')+'\n</script>');
}

if(require.main===module){
  const page=bundle();
  if(process.argv.includes('--serve')){
    const host='127.0.0.1',port=Number(process.env.PORT||3103);
    const server=require('node:http').createServer((req,res)=>{
      if(req.url.split('?')[0]!=='/'){res.writeHead(404);res.end();return}
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      res.end(page);
    });
    server.listen(port,host,()=>console.log('Village preview at http://'+host+':'+server.address().port+'/'));
  }else{
    const file=resolve(__dirname,'Glenmoss-3D.html');
    writeFileSync(file,page);
    console.log('Saved',file);
  }
}
module.exports=bundle;
