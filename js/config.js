  const API_KEY = 'fb195a905bf531daf7eb642dbf16c455'; 
  const OMDB_KEY = 'bb349eee';
  const CURRENT_CHANGELOG_VERSION = 'v8.17';

  // --- INITIALISATION DE LA BASE DE DONNÉES CLOUD (FIREBASE) ---
  const firebaseConfig = {
    apiKey: "AIzaSyA0syiijV_sB24t_vFBeaReOg-WF4x6SfE",
    authDomain: "cinecards.firebaseapp.com",
    projectId: "cinecards",
    storageBucket: "cinecards.firebasestorage.app",
    messagingSenderId: "372218012013",
    appId: "1:372218012013:web:3cf9d42e42174d1504fa64"
  };
  firebase.initializeApp(firebaseConfig);
  const db = firebase.firestore();

