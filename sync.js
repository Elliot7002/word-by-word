// Word by Word: account sign-in and sync between devices (Firebase).
// Books, reading places and speed settings are stored under users/<your account id>,
// and the security rules (firestore.rules) only let each account read and write its own data.
import cfg from './firebase-config.js';
import {initializeApp,getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,signOut,connectAuthEmulator,
  initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,getDocs,onSnapshot,writeBatch,connectFirestoreEmulator,waitForPendingWrites} from './vendor/firebase.js';

const W=window.WBW;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
if(cfg&&W)start();

function start(){
  const {emulator,...fbCfg}=cfg;
  const app=initializeApp(fbCfg);
  const auth=getAuth(app);
  const fs=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
  if(emulator){connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});connectFirestoreEmulator(fs,'127.0.0.1',8080)}

  let user=null,unsub=[],synced=false,pending=0,flushT=0,setQ=null,outArmed=false,msg='';
  const remote=new Map(),fetching=new Map(),posQ=new Map(),uploaded=new Set();
  const U=(...p)=>[fs,'users',user.uid,...p];
  const online=()=>navigator.onLine!==false;
  const status=()=>!online()?['','Offline. Changes will sync when you’re back online.']:(pending>0||fetching.size||!synced)?['busy','Syncing…']:['ok','Up to date'];
  const track=pr=>{pending++;W.refreshLib();updAcct();pr.catch(e=>console.warn('sync',e)).finally(()=>{pending--;W.refreshLib();updAcct()});return pr};

  /* ---------- uploading and downloading books ---------- */
  function upload(b){
    if(!user||!b||b.id==='sample'||!b.words)return;
    const enc=new TextEncoder(),chunks=[];let cur=[],bytes=0;
    for(const w of b.words){const n=enc.encode(w).length+1;if(bytes+n>700000&&cur.length){chunks.push(cur.join(' '));cur=[];bytes=0}cur.push(w);bytes+=n}
    if(cur.length)chunks.push(cur.join(' '));
    const batches=[];for(let i=0;i<chunks.length;i+=10){const bt=writeBatch(fs);chunks.slice(i,i+10).forEach((c,k)=>bt.set(doc(...U('books',b.id,'chunks',String(i+k))),{w:c}));batches.push(bt)}
    const last=batches.length?batches[batches.length-1]:writeBatch(fs);if(!batches.length)batches.push(last);
    last.set(doc(...U('books',b.id)),{title:b.title||'Untitled',author:b.author||'',count:b.words.length,chunks:chunks.length,paras:b.paras||[],chapters:(b.chapters||[]).map(c=>({t:String(c.t),s:c.s,d:c.d||0})),added:Date.now(),deleted:false});
    const lp=W.localPos(b.id);if(lp.at)last.set(doc(...U('progress',b.id)),lp);
    uploaded.add(b.id);
    batches.forEach(bt=>track(bt.commit()));
  }
  function fetchCloud(id,open){
    if(fetching.has(id))return fetching.get(id);
    const m=remote.get(id);if(!m||!user)return Promise.resolve();
    const uid=user.uid;
    const pr=(async()=>{
      const snap=await getDocs(collection(...U('books',id,'chunks')));
      if(snap.size<m.chunks)throw new Error('incomplete');
      const words=snap.docs.sort((a,b)=>+a.id-+b.id).map(d=>d.data().w).join(' ').split(' ');
      if(!user||user.uid!==uid)return;
      await W.saveBook({id,title:m.title,author:m.author,words,paras:m.paras||[],chapters:m.chapters||[],owner:uid});
      uploaded.add(id);
      if(open)await W.openById(id);else W.toast('“'+m.title+'” is now on this device');
    })();
    fetching.set(id,pr);W.refreshLib();
    pr.catch(()=>{if(open)W.toast(online()?'That book couldn’t be downloaded. Try again in a moment.':'That book needs internet to download the first time.')})
      .finally(()=>{fetching.delete(id);W.refreshLib();updAcct()});
    return pr;
  }
  W.fetchCloud=(id,open)=>{fetchCloud(id,open)};

  async function reconcile(fromServer){
    if(!user)return;
    const local=await W.listBooks(),have=new Set(local.map(b=>b.id));
    for(const [id,m] of remote){
      if(m.deleted){if(have.has(id)){await W.delBook(id).catch(()=>{});if(W.currentId()===id)W.openSample();W.toast('“'+m.title+'” was removed on another device')}continue}
      if(!have.has(id)&&online()&&!fetching.has(id))fetchCloud(id,false);
    }
    if(fromServer)for(const b of local)if(!remote.has(b.id)&&!uploaded.has(b.id)){const tx=await W.loadText(b.id);if(tx)upload({...b,...tx})}
    W.refreshLib();
  }

  /* ---------- places and settings ---------- */
  function flush(){
    clearTimeout(flushT);flushT=0;if(!user)return;
    for(const [id,v] of posQ)track(setDoc(doc(...U('progress',id)),v));
    posQ.clear();
    if(setQ){track(setDoc(doc(...U('meta','settings')),setQ));setQ=null}
  }
  const soon=ms=>{if(!flushT)flushT=setTimeout(flush,ms)};
  W.on('pos',(id,pos,at)=>{if(!user||id==='sample')return;posQ.set(id,{pos,at});soon(15000)});
  W.on('settings',o=>{if(!user)return;setQ=o;soon(3000)});
  W.on('flush',flush);
  W.on('book-added',b=>{if(user)upload(b)});
  W.on('book-removed',id=>{
    if(!user)return;const m=remote.get(id);const bt=writeBatch(fs);
    bt.set(doc(...U('books',id)),{title:m?.title||'',author:m?.author||'',deleted:true,removed:Date.now()});
    for(let i=0;i<(m?.chunks||0);i++)bt.delete(doc(...U('books',id,'chunks',String(i))));
    bt.delete(doc(...U('progress',id)));
    track(bt.commit());uploaded.delete(id);
    W.toast('Removed from all your devices');
  });
  addEventListener('online',()=>{W.refreshLib();updAcct();reconcile(false)});
  addEventListener('offline',()=>{W.refreshLib();updAcct()});

  /* ---------- signing in and out ---------- */
  onAuthStateChanged(auth,async u=>{
    unsub.forEach(f=>f());unsub=[];remote.clear();synced=false;user=u;outArmed=false;
    if(u){ // books opened before signing in join this account
      for(const b of await W.listAll())if(!b.owner){const tx=await W.loadText(b.id);if(tx)await W.saveBook({...b,...tx,owner:u.uid})}
    }
    await W.setOwner(u?u.uid:null);
    if(u){
      unsub.push(onSnapshot(collection(...U('books')),{includeMetadataChanges:true},snap=>{
        snap.docChanges().forEach(c=>{if(c.type==='removed')remote.delete(c.doc.id);else remote.set(c.doc.id,c.doc.data())});
        const fromServer=!snap.metadata.fromCache;if(fromServer)synced=true;
        reconcile(fromServer);updAcct();
      },e=>console.warn('books',e)));
      unsub.push(onSnapshot(collection(...U('progress')),snap=>{
        snap.docChanges().forEach(c=>{if(c.type!=='removed'){const d=c.doc.data();if(typeof d.pos==='number')W.applyPos(c.doc.id,d.pos,d.at||0)}});
      },e=>console.warn('progress',e)));
      unsub.push(onSnapshot(doc(...U('meta','settings')),d=>{
        const loc=W.localSettings();
        if(d.exists()&&(d.data().at||0)>=loc.at)W.applySettings(d.data());
        else if(loc.at&&!d.metadata.hasPendingWrites){setQ=loc;soon(1000)}
      },e=>console.warn('settings',e)));
    }
    W.refreshLib();updAcct(true);
  });

  /* ---------- library panel ---------- */
  W.libExtra=localIds=>{
    const ids=new Set(localIds);
    const rows=user?[...remote].filter(([id,m])=>!m.deleted&&!ids.has(id)).map(([id,m])=>({id,title:m.title,author:m.author,state:fetching.has(id)?'Downloading…':online()?'Tap to download':'Needs internet'})):[];
    const [c,t]=status();
    const top=user?'<div class="acct"><span class="n"><b>'+esc(user.email)+'</b><span class="dot '+c+'"></span>'+esc(t)+'</span><button class="btn2" data-acct>Account</button></div>'
      :'<div class="acct"><span class="n"><b>Not signed in</b>Sign in to keep your books and places in step on your phone and laptop.</span><button class="btn2" data-acct>Sign in</button></div>';
    return{top,rows,signedIn:!!user};
  };

  /* ---------- account sheet ---------- */
  function updAcct(force){
    if(W.sheetKind()!=='acct')return;
    const el=W.sheetBody,st=el.querySelector('#aSt');
    if(force||(!!user)!==(!!el.querySelector('#aOut')))return W.renderAcct(el);
    if(st){const [c,t]=status();st.innerHTML='<span class="dot '+c+'"></span>'+esc(t)}
  }
  W.renderAcct=el=>{
    if(user){
      const [c,t]=status();
      el.innerHTML='<div class="set"><label>Signed in as</label><p style="margin:4px 0 0;overflow-wrap:anywhere">'+esc(user.email)+'</p><p class="note" id="aSt"><span class="dot '+c+'"></span>'+esc(t)+'</p></div>'+
        '<p class="note">Books you open on any device signed in to this account appear on the others, and your place in each book follows you. Your speed and pause settings sync too. Text size and light or dark mode stay per device.</p>'+
        '<p class="note">It works offline: changes wait on this device and sync the next time you’re online.</p>'+
        '<div class="btns"><button class="btn2" id="aOut">Sign out</button></div><p class="note" id="aMsg" role="status">'+msg+'</p>';
      msg='';
      el.querySelector('#aOut').onclick=async e=>{
        const b=e.currentTarget;
        if((pending>0||posQ.size||setQ)&&!online()&&!outArmed){outArmed=true;b.textContent='Sign out anyway';el.querySelector('#aMsg').innerHTML='<span class="err">Some changes haven’t synced yet because you’re offline.</span> Signing out now loses them.';return}
        b.disabled=true;flush();
        if(online())await Promise.race([waitForPendingWrites(fs),new Promise(r=>setTimeout(r,5000))]).catch(()=>{});
        await signOut(auth);msg='';W.toast('Signed out. This account’s books are hidden until you sign in again.');
      };
      return;
    }
    el.innerHTML='<form id="aF" novalidate><p class="note">Sign in to keep your books and reading places in step on your phone and laptop. Each account only sees its own books.</p>'+
      '<label class="fld"><span>Email</span><input type="email" id="aE" autocomplete="username" inputmode="email" autocapitalize="off" required></label>'+
      '<label class="fld"><span>Password</span><input type="password" id="aP" autocomplete="current-password" minlength="6" required></label>'+
      '<div class="btns"><button class="btn" type="submit">Sign in</button><button class="btn2" type="button" id="aNew">Create account</button><button class="link" type="button" id="aReset">Forgot password?</button></div>'+
      '<p class="note" id="aMsg" role="status">'+msg+'</p></form>';
    msg='';
    const f=el.querySelector('#aF'),E=el.querySelector('#aE'),P=el.querySelector('#aP'),M=el.querySelector('#aMsg');
    const say=(t,err)=>{M.innerHTML=err?'<span class="err">'+esc(t)+'</span>':esc(t)};
    const go=async(fn,label)=>{
      const em=E.value.trim(),pw=P.value;
      if(!/^\S+@\S+\.\S+$/.test(em))return say('Enter your email address.',true);
      if(fn!=='reset'&&pw.length<6)return say('Passwords need at least 6 characters.',true);
      if(!online())return say('You need internet to sign in the first time. After that it works offline.',true);
      el.querySelectorAll('button').forEach(b=>b.disabled=true);say(label);
      try{
        if(fn==='in')await signInWithEmailAndPassword(auth,em,pw);
        else if(fn==='up'){await createUserWithEmailAndPassword(auth,em,pw);msg='Account created.'}
        else{await sendPasswordResetEmail(auth,em);say('If that email has an account, a reset link is on its way.');}
      }catch(e){say(nice(e),true)}
      finally{el.querySelectorAll('button').forEach(b=>b.disabled=false)}
    };
    f.onsubmit=e=>{e.preventDefault();go('in','Signing in…')};
    el.querySelector('#aNew').onclick=()=>{P.autocomplete='new-password';go('up','Creating your account…')};
    el.querySelector('#aReset').onclick=()=>go('reset','Sending…');
  };
  function nice(e){const c=e&&e.code||'';
    if(/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c))return'That email and password don’t match an account. Check them, or create an account.';
    if(/email-already-in-use/.test(c))return'There’s already an account with that email. Try signing in instead.';
    if(/weak-password/.test(c))return'Choose a longer password (at least 6 characters).';
    if(/invalid-email/.test(c))return'That email address doesn’t look right.';
    if(/network-request-failed/.test(c))return'Couldn’t reach the server. Check your internet connection.';
    if(/too-many-requests/.test(c))return'Too many tries. Wait a few minutes, then try again.';
    if(/operation-not-allowed/.test(c))return'Email sign-in isn’t switched on in Firebase yet (Authentication, Sign-in method, Email/Password).';
    if(/unauthorized-domain|requests-from-referer/.test(c))return'This website’s address isn’t on Firebase’s allowed list yet (Authentication, Settings, Authorized domains).';
    return'Something went wrong ('+(c||e?.message||'unknown')+').';}
}
