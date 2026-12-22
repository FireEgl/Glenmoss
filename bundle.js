// Pack all assets for a network-free single-file edition.
const fs = require('node:fs');
const path = require('node:path');
function bundle(connected=false) {
  const read = f=>fs.readFileSync(path.join(__dirname,f),'utf8');
  const font = f=>fs.readFileSync(path.join(__dirname,'assets',f)).toString('base64');
  const style=read('src/style.css').replace(/url\(\.\.\/assets\/(\w+\.ttf)\)/g,(_,f)=>'url(data:font/ttf;base64,'+font(f)+')');
  const license=['dmsans','jersey10'].map(n=>read('assets/'+n+'-LICENSE.txt')).join('\n');
  return read('index.html')
   .replace('<link rel="stylesheet" href="src/style.css">',()=>'<style>'+style+'</style>\n<!--\n'+license+'\n-->')
   .replace('<body>',connected?'<body data-connected="yes">':'<body>')
   .replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>'<script>\n'+read(name)+'\n</script>');
}
if(require.main===module)fs.writeFileSync(path.join(__dirname,'Glenmoss.html'),bundle());
module.exports=bundle;
