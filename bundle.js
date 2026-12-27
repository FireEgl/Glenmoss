// Pack all assets for a network-free single-file edition.
const fs = require('node:fs');
const path = require('node:path');
const version = require('./package.json').version;
const index = path.join(__dirname,'index.html');
const template = fs.readFileSync(index,'utf8');
const page = template.replace(/<footer id="version">.*?<\/footer>/,'<footer id="version">Glenmoss v'+version+'</footer>');
function bundle(connected=false,visitorsOnly=false) {
  const read = f=>fs.readFileSync(path.join(__dirname,f),'utf8');
  const font = f=>fs.readFileSync(path.join(__dirname,'assets',f)).toString('base64');
  const style=read('src/style.css').replace(/url\(\.\.\/assets\/(\w+\.ttf)\)/g,(_,f)=>'url(data:font/ttf;base64,'+font(f)+')');
  const license=['dmsans','jersey10'].map(n=>read('assets/'+n+'-LICENSE.txt')).join('\n');
  return page
   .replace('<link rel="stylesheet" href="src/style.css">',()=>'<style>'+style+'</style>\n<!--\n'+license+'\n-->')
   .replace('<body>',connected?'<body data-connected="yes"'+(visitorsOnly?' data-visitors-only':'')+'>':'<body>')
   .replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>'<script>\n'+read(name)+'\n</script>');
}
if(require.main===module){
  // Keep the unbundled page usable directly, with the same version as Node.
  if(page!==template)fs.writeFileSync(index,page);
  fs.writeFileSync(path.join(__dirname,'Glenmoss.html'),bundle());
}
module.exports=bundle;
