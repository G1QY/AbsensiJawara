function errorHandler(err,req,res,_next){
 const status=err.code==='LIMIT_FILE_SIZE'?413:err.code?.startsWith('LIMIT_')?400:Number.isInteger(err.status)&&err.status>=400&&err.status<=599?err.status:500;
 const logEntry={event:'request_failed',requestId:req.requestId,status,method:req.method};
 if(err.diagnostic?.component==='geocoder'&&typeof err.diagnostic.reason==='string'&&/^[a-z_]+$/.test(err.diagnostic.reason)){
  logEntry.component='geocoder';
  logEntry.reason=err.diagnostic.reason;
  if(Number.isInteger(err.diagnostic.providerStatus)&&err.diagnostic.providerStatus>=100&&err.diagnostic.providerStatus<=599)logEntry.providerStatus=err.diagnostic.providerStatus;
 }
 console.error(JSON.stringify(logEntry));
 const message=status>=500?'Terjadi kesalahan pada server.':process.env.NODE_ENV==='production'&&status===400?'Permintaan tidak valid.':err.message;
 res.status(status).json({message,requestId:req.requestId});
}
module.exports=errorHandler;
