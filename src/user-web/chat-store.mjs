// AES-GCM, non-extractable CryptoKey stored by structured clone in IndexedDB.
// Scoped by origin + immutable id + account identity; never stores JWTs/passwords.
export function chatStore(user) {
  const owner=`${location.origin}:${user.id}:${user.email||user.phone||''}`;
  let db;
  const open=()=>new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB||!globalThis.crypto?.subtle)return reject(new Error('Trình duyệt không hỗ trợ lưu chat mã hóa. Dùng HTTPS và trình duyệt mới nhé.'));
    const req=indexedDB.open('bepnha-chat-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('vault');
    req.onsuccess=()=>{db=req.result;resolve(db);};
    req.onerror=()=>reject(new Error('Không mở được bộ nhớ chat. Kiểm tra chế độ riêng tư/quyền lưu trữ.'));
  });
  const access=async(mode,fn)=>{if(!db)await open();return new Promise((resolve,reject)=>{
    const tx=db.transaction('vault',mode),req=fn(tx.objectStore('vault'));
    let value;req.onsuccess=()=>{value=req.result;};tx.oncomplete=()=>resolve(value);
    tx.onerror=()=>reject(tx.error||new Error('Không lưu được lịch sử chat.'));
  });};
  let chain=Promise.resolve();
  async function key() {
    let k=await access('readonly',s=>s.get(owner+':key'));
    if(!k){k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await access('readwrite',s=>s.put(k,owner+':key'));}
    return k;
  }
  return {
    async load() {
      const sealed=await access('readonly',s=>s.get(owner+':messages'));if(!sealed)return [];
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:sealed.iv,additionalData:new TextEncoder().encode(owner)},await key(),sealed.data);
      return JSON.parse(new TextDecoder().decode(plain));
    },
    save(messages) {
      const snapshot=structuredClone(messages.slice(-500));
      chain=chain.catch(()=>{}).then(async()=>{
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(owner)},await key(),new TextEncoder().encode(JSON.stringify(snapshot)));
        await access('readwrite',s=>s.put({iv,data},owner+':messages'));
      });return chain;
    },
    async clear(){await chain.catch(()=>{});await access('readwrite',s=>s.delete(owner+':messages'));},
  };
}
