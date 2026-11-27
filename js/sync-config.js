/*
 * OneDrive sync settings for this copy of Budget Builder.
 * Leave clientId empty to turn sync off. To turn it on, register a free app in
 * Microsoft Entra (README → "OneDrive sync") and paste its Application (client) ID.
 * The client ID isn't a secret — it only identifies the app at sign-in.
 */
window.BB_SYNC_CONFIG = {
    clientId: '',
    // 'consumers' = personal Microsoft accounts (Outlook.com, Hotmail, Live).
    // 'common' = personal plus work/school accounts (their admins may need to approve it).
    authority: 'https://login.microsoftonline.com/consumers'
};
