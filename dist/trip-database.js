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
   r.onerror=r.onblocked=()=>reject(Error('Trip history storage unavailable. Try opening the reports again.'));
  });
  opening=attempt;
  attempt.catch(()=>{if(opening===attempt)opening=null;});
  return attempt;
 }
 async function transaction(mode,operation){
  for(let attempt=0;attempt<2;attempt++){
   const connection=await openDB();
   try{
    return await new Promise((resolve,reject)=>{
     const tx=connection.transaction(store,mode);
     const read=operation(tx.objectStore(store));
     tx.oncomplete=()=>resolve(read.result);
     tx.onerror=tx.onabort=()=>reject(tx.error||Error('Trip history storage is unavailable.'));
    });
   }catch(error){
    if(!['InvalidStateError','AbortError'].includes(error.name)||attempt)throw error;
    invalidateDB(connection);
   }
  }
 }
 return transaction;
}
