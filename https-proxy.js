const https=require('node:https'),http=require('node:http'),fs=require('node:fs');
const tls={key:fs.readFileSync('/var/lib/crystal-tls/privkey.pem'),cert:fs.readFileSync('/var/lib/crystal-tls/fullchain.pem')};
https.createServer(tls,(req,res)=>{
 const headers={...req.headers,'x-real-ip':req.socket.remoteAddress};
 delete headers['x-forwarded-for'];
 const upstream=http.request({hostname:'127.0.0.1',port:8091,path:req.url,method:req.method,headers},r=>{
  res.writeHead(r.statusCode,r.headers);r.pipe(res);
 });
 upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end('Сервис временно недоступен')});
 req.pipe(upstream);
}).listen(8443,'0.0.0.0');
