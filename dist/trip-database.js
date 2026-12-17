'use strict';

function createTripDatabase(name,version,store,upgrade){
 let db=null,opening=null;
 function invalidateDB(connection){
  if(db!==connection)return;
  db=null;opening=null;
  connection?.close();
 }
 function openDB(){
  if(opening)return opening;
  const attempt=new Promise((resolve,reject)=>{
   const r=indexedDB.open(name,version);
   r.onupgradeneeded=()=>upgrade(r);
   r.onsuccess=()=>{
    const connection=r.result;
    if(opening!==attempt){connection.close();return;}
    db=connection;
    connection.onclose=connection.onversionchange=()=>invalidateDB(connection);
    resolve(connection);
   };
   r.onerror=()=>reject(r.error||Error('Trip history storage unavailable.'));
   r.onblocked=()=>reject(new DOMException('Trip storage is busy in another window.','InvalidStateError'));
  });
  opening=attempt;
  attempt.catch(()=>{if(opening===attempt)opening=null;});
  return attempt;
 }
 async function transaction(mode,operation){
  for(let attempt=0;attempt<2;attempt++){
   let connection;
   try{
    connection=await openDB();
    return await new Promise((resolve,reject)=>{
     const tx=connection.transaction(store,mode);
     const read=operation(tx.objectStore(store));
     tx.oncomplete=()=>resolve(read.result);
     tx.onabort=()=>reject(tx.error||read.error||new DOMException('Trip storage transaction was interrupted.','AbortError'));
    });
   }catch(error){
    if(!['InvalidStateError','AbortError'].includes(error.name)||attempt)throw error;
    if(connection)invalidateDB(connection);
   }
  }
 }
 return transaction;
}
