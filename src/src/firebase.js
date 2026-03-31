import { initializeApp } from "firebase/app"
import { getAuth } from "firebase/auth"
import { getFirestore } from "firebase/firestore"

const firebaseConfig = {
  apiKey: "AIzaSyDsBo3Xffq6g1PPhR2M2y0ZVFuf2kj4v-4",
  authDomain: "quickinsure-40058.firebaseapp.com",
  projectId: "quickinsure-40058",
  storageBucket: "quickinsure-40058.firebasestorage.app",
  messagingSenderId: "237640698895",
  appId: "1:237640698895:web:8bda08bd15255848dc277a"
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)