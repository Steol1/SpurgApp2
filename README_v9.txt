SpurgApp v9 - rifinitura UI

SPURGAPP v8 - M365 READY

BUILD DI SVILUPPO
- Login locale temporaneo
- Primo accesso: admin / admin
- Area ADMIN per creare, modificare, attivare e disattivare utenze
- Assegnazione Comuni/commesse agli operatori
- Ruoli: ADMIN, SUPERVISOR, OPERATOR
- Ogni intervento registra operatore, impresa, squadra e stato sync PENDING
- Indicatore interventi da sincronizzare
- Dati e foto restano in IndexedDB fino al collegamento Microsoft 365

ARCHITETTURA TARGET
- Microsoft Entra ID: autenticazione
- SharePoint List: metadati interventi/commesse
- SharePoint Document Library: foto PRIMA/DOPO
- Microsoft Graph: sincronizzazione PWA <-> Microsoft 365

NOTA DI SICUREZZA
Le credenziali locali della v8 servono esclusivamente al collaudo UX.
Non devono essere utilizzate in produzione. Con Entra ID SpurgApp non conserverà password applicative.
