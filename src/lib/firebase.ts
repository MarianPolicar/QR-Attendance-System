
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyA3v-HMBp0U90je6iz7G5asZ60lGRr8iuw",
  authDomain: "attendance-tracking-syst-79857.firebaseapp.com",
  projectId: "attendance-tracking-syst-79857",
  storageBucket: "attendance-tracking-syst-79857.firebasestorage.app",
  messagingSenderId: "148293476000",
  appId: "1:148293476000:web:9ee09251f20c9ba55333c5",
  measurementId: "G-737CV6TDDS"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
export const auth = getAuth(app);
export const db = getFirestore(app);
export const analytics = getAnalytics(app);

// Secondary app/auth for privileged operations that should not affect the main session
const secondaryApp = initializeApp(firebaseConfig, 'Secondary');
export const secondaryAuth = getAuth(secondaryApp);

export default app;
