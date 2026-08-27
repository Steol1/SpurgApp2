SPURGAPP v7 - BRIDGE ANDROID NATIVO

Obiettivo:
- Volume+ = azione primaria in tutta l'app.
- Volume- = indietro/annulla.
- Fotocamera integrata CameraX.
- Volume+ dentro la fotocamera = scatta.
- Nessun popup "OK / Usa foto": al salvataggio CameraX la foto viene accettata automaticamente e restituita alla WebView.
- Touch resta sempre disponibile.

Questa cartella contiene i sorgenti da integrare nel progetto Capacitor Android.
Non è un APK compilato: per compilare servono Android Studio/SDK e il progetto Capacitor.

Flusso standard senza togliere i guanti:
VOL+ Nuovo pozzetto -> VOL+ Foto PRIMA -> VOL+ scatto -> VOL+ Foto DOPO -> VOL+ scatto -> VOL+ Chiudi e rendiconta.

La PWA continua a funzionare su GitHub Pages. Nel browser usa il normale input fotocamera; la fotocamera integrata e l'intercettazione affidabile dei tasti volume diventano attive nella build APK.
