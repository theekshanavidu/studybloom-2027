import {initializeApp} from './firebase-app.js';
import {getFirestore,doc,getDoc,runTransaction,serverTimestamp} from './firebase-firestore-lite.js';

const firebaseConfig={
 apiKey:'AIzaSyDCpGLiRoEGGxCi7e4o-8y9E1BrRwYk_y4',
 authDomain:'theekshana-7286.firebaseapp.com',
 projectId:'theekshana-7286',
 storageBucket:'theekshana-7286.firebasestorage.app',
 messagingSenderId:'206563655417',
 appId:'1:206563655417:web:05ee80e7859ad9b5576c28'
};
const firestore=getFirestore(initializeApp(firebaseConfig));
function target(profile){
 if(!['theekshana','ashinsha'].includes(profile))throw Error('profile');
 return doc(firestore,'studyBloom2027',profile);
}
function unpack(snap){
 if(!snap.exists())return null;
 const data=snap.data();
 if(data.schema!==1||data.profile!==snap.id||typeof data.payload!=='string')throw Error('format');
 return JSON.parse(data.payload);
}
export async function read(profile){return unpack(await getDoc(target(profile)))}
export async function commit(profile,apply){
 const ref=target(profile);
 return runTransaction(firestore,async tx=>{
  const snap=await tx.get(ref),state=apply(unpack(snap)),payload=JSON.stringify(state);
  if(new TextEncoder().encode(payload).length>750000)throw Error('size');
  tx.set(ref,{schema:1,profile,payload,updatedAt:serverTimestamp()});
  return state;
 },{maxAttempts:4});
}
