window.APP_CONFIG = {
  brandName: 'STAPELIAD COLLECTOR',
  brandTag: 'MY STAPELIAD COLLECTION',
  footerName: 'Stapeliad Collector v2.2',
  footerNote: 'Offline-first IndexedDB · Zero tracking',
  dbName: 'stapeliads-research-explorer',
  dbVersion: 1,
  legacyDbNames: ['stapeliads-research-explorer-v1-2', 'stapeliads-research-explorer-v1-1'],
  // ---- Demo copy & paid licence ----
  // The app is a fully working DEMO COPY until the buyer enters an unlock code.
  // Fill in your EFT details and where buyers send proof of payment, then the licence screen shows them.
  demoCopy: true,
  licence: {
    price: 'R149',
    sellerName: 'Henry van der Schyff',
    bank: 'Absa',
    accountName: 'Henry van der Schyff',
    accountNumber: '4084146979',
    branchCode: '632005',
    accountType: 'Cheque',
    swift: 'ABSAZAJJ',   // SWIFT/BIC for international transfers
    reference: 'Your name and surname',
    sendProofTo: 'henry.desto@gmail.com',   // an e-mail address gets a “Send proof of payment” button
    sellerWhatsApp: ''   // optional: your WhatsApp number in international form, e.g. '27821234567', for “Ask for my code again"
    // (The public key that checks unlock codes is in licence.js.)
  },
  contactEmail: 'henry.desto@gmail.com',   // shown under the Terms & Conditions
  backupReminderDays: 14,
  maxPhotoDimension: 1200,
  importPhotoDimension: 900,   // photos brought in from an Excel list are made smaller to save space
  photoQuality: 0.82,
  maxMacroDimension: 2400,
  macroQuality: 0.9,
  // ---- v1.6.8 photo enhancement & steady shot ----
  enhanceDefault: true,      // ✨ Enhance starts switched on (natural colour, automatic brightness)
  cameraExposureComp: -0.7,  // in-app camera: a little darker for flowers & macro, where the phone allows it
  stemExposureComp: -0.3,    // ... and for stem / habit photos
  steadyThreshold: 4,        // steady shot waits until the phone turns less than this (degrees per second)
  shakeWarn: 12,             // warn "may be blurry" above this movement at the moment of the photo
  burstFrames: 4             // macro: take this many quick frames and keep the sharpest
};
