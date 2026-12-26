'use strict';

const inventory='https://maps.gov.bc.ca/arcgis/rest/services/whse/bcgw_pub_whse_imagery_and_base_maps/MapServer/6/query';

module.exports=async(req,res)=>{
 res.setHeader('Content-Type','application/json');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Use GET'});}
 const params=new URL(req.url,'http://localhost').searchParams;
 const box=(params.get('geometry')||'').split(',').map(Number);
 const [west,south,east,north]=box;
 if(box.length!==4||box.some(n=>!Number.isFinite(n))||west< -140||east> -113||south<47||north>61||
    east<=west||north<=south||east-west>.25||north-south>.1)return res.status(400).json({error:'Invalid BC inventory area'});
 const query=new URLSearchParams({f:'json',where:'1=1',geometry:box.join(','),geometryType:'esriGeometryEnvelope',
  inSR:'4326',outSR:'4326',returnM:'true',outFields:'LKI_ROUTE_ID,HIGHWAY_NUMBER,LKI_SEGMENT_LENGTH,LKI_SEGMENT_NAME,LKI_SEGMENT_DIRECTION',resultRecordCount:'150'});
 try{
  const response=await fetch(inventory+'?'+query,{signal:AbortSignal.timeout(7500)});
  const data=await response.json();
  if(!response.ok||!Array.isArray(data.features))throw Error('BC inventory unavailable');
  res.setHeader('Cache-Control','public, max-age=1800');
  return res.status(200).json({features:data.features});
 }catch{
  res.setHeader('Cache-Control','no-store');
  return res.status(502).json({error:'BC inventory unavailable'});
 }
};
