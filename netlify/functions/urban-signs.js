'use strict';
const {connectLambda,getStore}=require('@netlify/blobs');
const {adapt}=require('../lib/http-adapter.cjs');
const {createHandler}=require('../../api/urban-signs.cjs');
let handler;
exports.handler=event=>{
 if(!handler){
  let store;
  try{connectLambda(event);store=getStore('rahyar-urban-signs');}catch{ /* Allow upstream reads when storage is temporarily unavailable. */ }
  handler=adapt(createHandler({store}));
 }
 return handler(event);
};
