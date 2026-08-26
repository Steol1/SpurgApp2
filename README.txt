BRIDGE TASTI FISICI ANDROID - POZZETTI v4

Volume +  -> PRIMARY (azione principale contestuale)
Volume -  -> BACK (indietro)
Camera    -> PRIMARY

La PWA espone già window.PozzettiHardware.action("PRIMARY"|"BACK").
Questo file MainActivity.kt è il lato nativo da usare quando la webapp viene impacchettata con Capacitor.

Per test da PC senza APK:
F8 = simula Volume +
F7 = simula Volume -

Nota: Chrome/PWA Android non garantisce l'intercettazione dei tasti volume; il bridge nativo è la soluzione affidabile.
