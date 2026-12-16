// Réglages de connexion Google de MesNotes.
// Remplis une seule fois lors de la mise en place (voir LISEZMOI.md).
window.MESNOTES_CONFIG = {
  CLIENT_ID: '',   // « ID client OAuth » (se termine par .apps.googleusercontent.com)
  API_KEY: '',     // « Clé API » (pour ouvrir une note partagée avec vous)
  APP_ID: '',      // « Numéro du projet » Google Cloud (chiffres uniquement)
  API_BASE: 'https://www.googleapis.com',
  MOCK: false,     // utilisé seulement par les tests automatiques
};
