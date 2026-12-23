# RelayForge 1.2 · Connect your test accounts

Use the original [Command Centre](http://127.0.0.1:4173/) on this Mac. **No live writes have been approved.** Connecting accounts stores permissions. It does not send mail, post a message or append a row. Keep any live approvals pending until you have chosen test destinations and explicitly decided to send.

## 1. One Google app for Gmail and Sheets

1. Open [Google Cloud projects](https://console.cloud.google.com/projectcreate). Create a dedicated project such as RelayForge Local or use an existing unbilled test project. Stay on the no-cost Standard tier. Do not enroll in paid tiers, attach billing or buy a domain. If asked for payment, stop. See [Gmail quotas](https://developers.google.com/workspace/gmail/api/reference/quota) and [Sheets limits](https://developers.google.com/workspace/sheets/api/limits).
2. Check the project selector on each page. Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com).
3. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), select **Get started** if shown. Under Branding, enter RelayForge Local and your support and contact emails. For a personal Google account choose **External**, stay in **Testing**, and add your own test Google account under **Audience → Test users**. Follow any Workspace administrator restrictions.
4. Under **Data Access → Add or remove scopes**, add only `https://www.googleapis.com/auth/gmail.send` and `https://www.googleapis.com/auth/spreadsheets`. The first allows sending mail. The second allows broad spreadsheet access, even though RelayForge implements only append. Use a dedicated account with minimal access.
5. Under [Clients](https://console.cloud.google.com/auth/clients), choose **Create client → Web application**. Use RelayForge Mac as the name. Under **Authorized redirect URIs**, enter exactly `http://127.0.0.1:4175/oauth/callback`. Leave JavaScript origins empty. Download the JSON at creation time and keep it outside the project in a private folder.
6. In the VS Code terminal opened at the project root run `npm run oauth:setup`. Type `google`, enter the file path only, then confirm with `yes`. Do not paste JSON or secrets into the terminal, chat or graph. The helper checks the client type and callback, refuses conflicting settings and preserves the vault key. Keep or remove the download securely after import.

Google references include [consent and test users](https://developers.google.com/workspace/guides/configure-oauth-consent), [web credentials](https://developers.google.com/workspace/guides/create-credentials) and [web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).

## 2. Slack without a public tunnel

This optional desktop flow uses a **user token**. Approved posts will appear as you. If you require a bot identity, skip these steps and read the bot alternative below.

1. Open [Slack apps](https://api.slack.com/apps), choose **Create New App → From scratch**, select your existing free test workspace and enter RelayForge Local. Respect workspace approval requirements.
2. Use a **new** app. Under **OAuth & Permissions**, enable **PKCE** only if you accept that this marks the app as a public client. Slack documents that undoing this requires contacting support. Desktop redirects cannot request bot scopes. [Slack PKCE requirements](https://docs.slack.dev/authentication/using-pkce/)
3. Add `http://localhost:4175/oauth/callback` under **Redirect URLs** and save it. Use the word localhost for Slack and the numeric address above for Google. Under **User Token Scopes** add only `chat:write`. Leave Bot Token Scopes empty. If Slack rejects the redirect, check PKCE and workspace rules. Do not expose the local editor as a workaround.
4. Under **Basic Information → App Credentials**, find the numeric Client ID with a dot. Run `npm run oauth:setup`, choose `slack`, enter the client ID and confirm. No Slack client secret, signing secret or access token is needed in this mode.
5. Use the RelayForge consent flow below. Do not copy browser callback URLs or provider tokens into chat. Revoked or expired user grants may require reconnection.

**Bot alternative** — Existing confidential Slack apps can retain the previous HTTPS flow with bot `chat:write`, SLACK_OAUTH_MODE=bot, SLACK_CLIENT_ID, SLACK_CLIENT_SECRET and an approved HTTPS SLACK_REDIRECT_URI ending in /oauth/callback. See [LIVE.md](LIVE.md) and [Slack OAuth](https://docs.slack.dev/authentication/installing-with-oauth/). No public callback or tunnel was provisioned.

## 3. Finish consent locally

- Check `npm run oauth:status`. It prints setup issues and whether a grant is stored. No tokens are shown. If you changed .env after startup, restart the coordinator once for the dashboard to load the new settings. Avoid starting a second copy on port 4173.
- Open **Mail operations → OAuth connections**. Choose **Connect Gmail**, sign in with your Google test user, review the requested scope and grant access. After the confirmation page, return and choose **Refresh status**. Repeat separately for **Google Sheets** and **Slack**. Each attempt has a five-minute lifetime. Only one can listen on loopback port 4175 at a time.
- Alternatively, without using the dashboard, run `npm run connect -- gmail`, then `npm run connect -- sheets`, then `npm run connect -- slack`. Open each private link locally and finish consent before starting the next command. The coordinator also needs current settings for later token refresh.
- **Grant stored** confirms local storage, not a live provider check. If you selected the wrong account, run `npm run connect -- gmail disconnect` with the corresponding provider and revoke access at the provider. Never replace the vault key to troubleshoot authorization.

## 4. Test without sending

Run `npm run test:oauth`. This uses temporary credentials, disposable SQLite databases, real loopback callbacks, the actual worker and outbox, and mocked OAuth and provider responses. It checks the three actions in sequence and verifies a fresh decision for each. No sign-in is needed. Use `npm run test:browser` for the isolated Command Centre regression. Live account tests, provider receipts and final delivery remain unverified.
