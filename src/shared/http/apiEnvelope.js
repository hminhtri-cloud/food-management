const {randomUUID}=require('node:crypto');
module.exports=(req,res,next)=>{
 req.requestId=randomUUID();res.set('X-Request-ID',req.requestId);
 const json=res.json.bind(res);res.json=data=>{
  if(res.statusCode>=400&&data&&typeof data==='object'&&!data.error){const codes={400:'INVALID_INPUT',401:'UNAUTHENTICATED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',413:'PAYLOAD_TOO_LARGE',422:'UNPROCESSABLE_CONTENT',429:'RATE_LIMITED',502:'UPSTREAM_ERROR',503:'SERVICE_UNAVAILABLE',504:'UPSTREAM_TIMEOUT'};
 data={...data,error:{code:codes[res.statusCode]||'INTERNAL_ERROR',message:data.message||'Lỗi yêu cầu',requestId:req.requestId,...(data.details?{details:data.details}:{})}};}
 return json(data);};next();
};
