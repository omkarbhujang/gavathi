GAVATHI SHETMAL – FIREBASE STAGE 1

या ZIP मध्ये मूळ वेबसाइटच्या पाचही फाईल्स जशाच्या तशा ठेवल्या आहेत. अतिरिक्त firebase-migrate.html ही सहाय्यक फाईल आहे.

उद्देश: त्याच browser मधील Local Storage मधून products Firestore च्या products collection मध्ये कॉपी करणे. ही पहिली migration पायरी आहे; storefront/admin चे पूर्ण live sync किंवा Firebase Auth login अजून बदललेले नाही.

वापरण्यापूर्वी:
1. Firebase Console > Authentication > Sign-in method मध्ये Email/Password enabled असावे.
2. Authentication > Users मध्ये admin email user तयार असावा.
3. Firestore Rules मध्ये products collection साठी admin email write permission असावी.
4. firebase-migrate.html browser मध्ये тойाच origin/domain वर serve कर, जिथे index.html/admin.html वापरले जातात. file:// वरून उघडल्यास वेगळे Local Storage मिळू शकते.
5. Firebase Web App Config मधील apiKey, authDomain, projectId, appId ही चार values टाक. Password फक्त login field मध्ये टाक; कोणालाही पाठवू नकोस.
6. Admin Login करून Products Firestore मध्ये कॉपी कर.

टीप: Orders, categories, customers, coupons, settings आणि admin panel चे live multi-device sync हा पुढचा टप्पा आहे. Firebase Storage वापरलेले नाही. मूळ Local Storage data delete होत नाही.
