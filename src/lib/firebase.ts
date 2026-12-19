import { getApp, getApps, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import {
  type Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyA0YR0m6_z4vaXsP8Pkkoz7Et_MGpLI-2o',
  authDomain: 'ai-travel-planner-cd399.firebaseapp.com',
  projectId: 'ai-travel-planner-cd399',
  storageBucket: 'ai-travel-planner-cd399.firebasestorage.app',
  messagingSenderId: '382337304880',
  appId: '1:382337304880:web:718ff89041a06fb0c560f5',
};

export const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    return getFirestore(firebaseApp);
  }
}

export const db = createFirestoreInstance();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let connectionTested = false;

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  if (!auth.currentUser) {
    return false;
  }
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      connectionTested = false;
      console.error('Firestore appears offline. Please check your Firebase configuration.');
      return false;
    }
    // Permission denied or missing test doc still confirms server reachability
    return true;
  }
}
