import express from 'express';
const app=express();
app.get('/api/hello',(req,res)=>{
  if(req.headers.origin===process.env.VENDI_PREVIEW_ORIGIN) {
    res.set('Access-Control-Allow-Origin',process.env.VENDI_PREVIEW_ORIGIN);
    res.vary('Origin');
  }
  res.json({message:'Hello from the backend'});
});
app.listen(Number(process.env.PORT || 4100),'0.0.0.0');
