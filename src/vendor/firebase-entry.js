export {initializeApp} from 'firebase/app';
export {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,signOut,connectAuthEmulator} from 'firebase/auth';
export {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,getDocs,onSnapshot,writeBatch,connectFirestoreEmulator,waitForPendingWrites,terminate} from 'firebase/firestore';
